import csv
import ast
import hashlib
import json
import math
import os
import re
import sqlite3
import tempfile
import uuid
import zipfile
from contextlib import contextmanager
from datetime import date, datetime
from decimal import Decimal, InvalidOperation
from pathlib import Path
from typing import Dict, Iterable, Optional, Tuple


class DatasetError(ValueError):
    def __init__(self, code, message, status_code=422, details=None):
        super().__init__(message)
        self.code = code
        self.status_code = status_code
        self.details = details


ROLES = {
    "date": "date",
    "conversion_date": "date",
    "revenue": "number",
    "spend": "number",
    "delivery_cost": "number",
    "contribution": "number",
    "lead_score": "number",
    "calendar_year": "number",
    "calendar_month": "number",
    "contacted": "number",
    "qualified": "number",
    "converted": "number",
    "status": "category",
    "source": "category",
    "campaign": "category",
    "region": "category",
    "service": "category",
    "industry": "category",
    "conversion_type": "category",
    "data_origin": "category",
    "consultation_booked": "number",
    "consultation_completed": "number",
    "surgery_booked": "number",
    "surgery_completed": "number",
    "cancelled": "number",
    "days_to_first_contact": "number",
    "lead_id": "category",
    "customer_id": "category",
}
GROUPS = {"month", "year", "source", "campaign", "region", "service", "status"}
MAX_COLUMNS = 100
MAX_CELL_CHARACTERS = 10000
MAX_PREVIEW_ROWS = 100000
PREVIEW_LIMIT = 12


def _column_type(value):
    if value is None or not str(value).strip():
        return "empty"
    text = str(value).strip()
    if text[:1] in ("$", "€", "£", "¥"):
        try:
            Decimal(text[1:].replace(",", ""))
            return "currency"
        except InvalidOperation:
            pass
    try:
        Decimal(text.replace(",", "").replace("$", "").replace("%", ""))
        return "number"
    except InvalidOperation:
        pass
    try:
        _parse_date(text)
        return "date"
    except ValueError:
        return "category"


def _parse_date(value):
    text = str(value or "").strip()
    if not text:
        raise ValueError("date is required")
    try:
        return date.fromisoformat(text[:10]).isoformat()
    except ValueError:
        pass
    for pattern in ("%m/%d/%Y", "%m/%d/%y", "%Y/%m/%d"):
        try:
            return datetime.strptime(text, pattern).date().isoformat()
        except ValueError:
            continue
    raise ValueError("date must use ISO, YYYY/MM/DD, or US month/day format")


def _parse_number(value):
    if value is None or str(value).strip() == "":
        return None
    text = str(value).strip().replace(",", "").replace("%", "")
    if text[:1] in ("$", "€", "£", "¥"):
        text = text[1:]
    try:
        number = Decimal(text)
    except InvalidOperation as error:
        raise ValueError("expected a numeric value") from error
    if not number.is_finite():
        raise ValueError("number must be finite")
    return float(number)


def _suggest_role(header):
    normalized = re.sub(r"[^a-z0-9]+", "_", header.casefold()).strip("_")
    aliases = {
        "date": ("date", "created_at", "lead_date", "event_date", "month"),
        "revenue": ("revenue", "revenue_gbp", "sales", "amount", "income", "contract_value"),
        "spend": ("spend", "cost", "marketing_cost", "marketing_cost_gbp", "ad_cost", "expenditure"),
        "delivery_cost": ("delivery_cost", "delivery_or_procedure_cost_gbp", "procedure_cost"),
        "contribution": ("contribution", "contribution_gbp", "margin"),
        "lead_score": ("lead_score", "score"),
        "calendar_year": ("year", "calendar_year"),
        "calendar_month": ("month", "calendar_month"),
        "contacted": ("contacted", "contacted_flag"),
        "qualified": ("qualified", "qualified_flag"),
        "converted": ("converted", "converted_flag"),
        "status": ("status", "lead_status", "lead_stage", "stage", "outcome"),
        "source": ("source", "lead_source", "channel", "traffic_source"),
        "campaign": ("campaign", "campaign_id", "campaign_name"),
        "region": ("region", "location", "country", "city"),
        "service": ("service", "service_interest", "procedure", "product"),
        "industry": ("industry", "industry_profile", "business_type"),
        "conversion_type": ("conversion_type",),
        "data_origin": ("data_origin", "data_source"),
        "lead_id": ("lead_id", "enquiry_id", "inquiry_id"),
        "customer_id": ("customer_id", "client_id", "patient_id"),
        "consultation_booked": ("consultation_booked", "consultations_booked", "consultation_or_meeting_booked_flag"),
        "consultation_completed": ("consultation_completed", "consultations_completed", "consultation_or_meeting_completed_flag"),
        "surgery_booked": ("surgery_booked", "surgeries_booked", "surgery_booked_flag"),
        "surgery_completed": ("surgery_completed", "surgeries_completed", "surgery_performed", "surgery_completed_flag"),
        "cancelled": ("cancelled", "cancellations", "no_shows", "cancelled_flag"),
        "days_to_first_contact": ("days_to_first_contact",),
        "conversion_date": ("conversion_date",),
    }
    for role, names in aliases.items():
        if normalized in names:
            return role
    return None


class DatasetStore:
    def __init__(self, data_dir, max_upload_bytes=50 * 1024 * 1024, max_rows=250000):
        self.data_dir = Path(data_dir).resolve()
        self.path = self.data_dir / "analytics.sqlite3"
        self.staging_dir = self.data_dir / ".dataset-staging"
        self.max_upload_bytes = max_upload_bytes
        self.max_rows = max_rows
        self.data_dir.mkdir(parents=True, exist_ok=True)
        self.staging_dir.mkdir(parents=True, exist_ok=True)
        os.chmod(str(self.data_dir), 0o700)
        os.chmod(str(self.staging_dir), 0o700)
        with self._connection() as connection:
            connection.executescript(
                """
                CREATE TABLE IF NOT EXISTS datasets (
                    dataset_id TEXT PRIMARY KEY,
                    filename TEXT NOT NULL,
                    profile TEXT NOT NULL,
                    imported_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
                    file_sha256 TEXT NOT NULL,
                    row_count INTEGER NOT NULL,
                    invalid_rows INTEGER NOT NULL,
                    duplicate_rows INTEGER NOT NULL,
                    excluded_rows INTEGER NOT NULL DEFAULT 0,
                    mappings_json TEXT NOT NULL,
                    warnings_json TEXT NOT NULL,
                    first_date TEXT,
                    last_date TEXT,
                    active INTEGER NOT NULL DEFAULT 0
                );
                CREATE UNIQUE INDEX IF NOT EXISTS datasets_profile_digest
                    ON datasets(profile, file_sha256);
                CREATE TABLE IF NOT EXISTS dataset_rows (
                    dataset_id TEXT NOT NULL REFERENCES datasets(dataset_id)
                        ON DELETE CASCADE,
                    row_number INTEGER NOT NULL,
                    row_hash TEXT NOT NULL,
                    values_json TEXT NOT NULL,
                    PRIMARY KEY(dataset_id, row_number)
                );
                CREATE INDEX IF NOT EXISTS dataset_rows_hash
                    ON dataset_rows(dataset_id, row_hash);
                """
            )
            columns = {
                row["name"]
                for row in connection.execute("PRAGMA table_info(datasets)")
            }
            if "first_date" not in columns:
                connection.execute("ALTER TABLE datasets ADD COLUMN first_date TEXT")
            if "last_date" not in columns:
                connection.execute("ALTER TABLE datasets ADD COLUMN last_date TEXT")
            if "excluded_rows" not in columns:
                connection.execute(
                    "ALTER TABLE datasets ADD COLUMN excluded_rows INTEGER NOT NULL DEFAULT 0"
                )
        os.chmod(str(self.path), 0o600)
        self._remove_expired_staging()

    def _connect(self):
        connection = sqlite3.connect(str(self.path), timeout=30)
        connection.row_factory = sqlite3.Row
        connection.execute("PRAGMA foreign_keys = ON")
        connection.execute("PRAGMA journal_mode = WAL")
        return connection

    @contextmanager
    def _connection(self):
        connection = self._connect()
        try:
            with connection:
                yield connection
        finally:
            connection.close()

    def _remove_expired_staging(self):
        for path in self.staging_dir.iterdir():
            if path.is_file():
                try:
                    path.unlink()
                except OSError:
                    pass

    def stage_upload(self, filename, content):
        suffix = Path(str(filename or "").replace("\\", "/")).suffix.lower()
        if suffix not in (".csv", ".xlsx"):
            raise DatasetError("unsupported_file_type", "Upload a CSV or XLSX file.", 415)
        if not content or len(content) > self.max_upload_bytes:
            raise DatasetError("upload_too_large_or_empty", "Dataset is empty or exceeds the file size limit.", 413)
        if suffix == ".xlsx" and not content.startswith(b"PK\x03\x04"):
            raise DatasetError("invalid_xlsx", "The XLSX file signature is invalid.")
        stage_id = uuid.uuid4().hex
        stage_path = self.staging_dir / (stage_id + suffix)
        with open(str(stage_path), "xb") as output:
            output.write(content)
        os.chmod(str(stage_path), 0o600)
        try:
            columns, sample_rows, row_count = self._inspect(stage_path)
        except Exception:
            stage_path.unlink(missing_ok=True)
            raise
        return {
            "preview_id": stage_id,
            "filename": self._safe_filename(filename),
            "file_sha256": hashlib.sha256(content).hexdigest(),
            "row_count": row_count,
            "columns": [
                {
                    "name": name,
                    "inferred_type": self._infer_column_type(name, sample_rows),
                    "suggested_role": _suggest_role(name),
                }
                for name in columns
            ],
            "sample_rows": sample_rows[:PREVIEW_LIMIT],
        }

    def _stage_path(self, preview_id):
        if not isinstance(preview_id, str) or not re.fullmatch(r"[a-f0-9]{32}", preview_id):
            raise DatasetError("preview_not_found", "Dataset preview has expired or does not exist.", 404)
        matches = list(self.staging_dir.glob(preview_id + ".*"))
        if len(matches) != 1 or not matches[0].is_file() or matches[0].is_symlink():
            raise DatasetError("preview_not_found", "Dataset preview has expired or does not exist.", 404)
        if matches[0].resolve().parent != self.staging_dir.resolve():
            raise DatasetError("preview_not_found", "Dataset preview has expired or does not exist.", 404)
        return matches[0]

    def _iter_rows(self, path):
        if path.suffix == ".xlsx":
            try:
                from openpyxl import load_workbook
            except ImportError as error:
                raise DatasetError("xlsx_dependency_unavailable", "XLSX support requires the openpyxl dependency.", 503) from error
            try:
                with zipfile.ZipFile(str(path)) as archive:
                    entries = archive.infolist()
                    if (
                        len(entries) > 5000
                        or sum(entry.file_size for entry in entries) > self.max_upload_bytes * 100
                        or any(entry.file_size > max(entry.compress_size, 1) * 1000 for entry in entries)
                        or any("vbaproject" in entry.filename.casefold() for entry in entries)
                    ):
                        raise DatasetError("unsafe_xlsx", "Workbook archive exceeds safe processing limits.")
                workbook = load_workbook(str(path), read_only=True, data_only=True)
                worksheet = workbook.active
                iterator = worksheet.iter_rows(values_only=True)
                header = next(iterator, None)
            except Exception as error:
                raise DatasetError("invalid_xlsx", "The workbook could not be read.") from error
            if header is None:
                raise DatasetError("empty_dataset", "The worksheet contains no header row.")
            headers = self._clean_headers(header)
            try:
                for row_number, values in enumerate(iterator, start=2):
                    if row_number > self.max_rows + 1:
                        raise DatasetError("too_many_rows", "Dataset exceeds the configured row limit.", 413)
                    yield row_number, self._record(headers, values)
            finally:
                workbook.close()
            return

        try:
            with path.open("r", encoding="utf-8-sig", newline="") as source:
                reader = csv.reader(source)
                header = next(reader, None)
                if header is None:
                    raise DatasetError("empty_dataset", "CSV has no header row.")
                headers = self._clean_headers(header)
                for row_number, values in enumerate(reader, start=2):
                    if row_number > self.max_rows + 1:
                        raise DatasetError("too_many_rows", "Dataset exceeds the configured row limit.", 413)
                    if not values or all(not str(value).strip() for value in values):
                        continue
                    yield row_number, self._record(headers, values)
        except UnicodeDecodeError as error:
            raise DatasetError("unsupported_encoding", "CSV must be valid UTF-8 (a UTF-8 BOM is supported).") from error
        except OSError as error:
            raise DatasetError("dataset_read_failed", "The staged dataset could not be read.", 500) from error
        except csv.Error as error:
            raise DatasetError("malformed_csv", "CSV contains malformed quoting or rows.") from error

    @staticmethod
    def _clean_headers(header):
        headers = [str(value or "").strip() for value in header]
        if not headers or len(headers) > MAX_COLUMNS or any(not item for item in headers):
            raise DatasetError("invalid_headers", "Headers must be non-empty and contain at most 100 columns.")
        if len({item.casefold() for item in headers}) != len(headers):
            raise DatasetError("duplicate_headers", "Column headers must be unique.")
        return headers

    @staticmethod
    def _record(headers, values):
        if len(values) > len(headers):
            raise DatasetError("invalid_row_width", "A row contains more values than the header.")
        record = {}
        for index, name in enumerate(headers):
            value = values[index] if index < len(values) else None
            if value is None:
                record[name] = ""
                continue
            text = value.isoformat() if hasattr(value, "isoformat") else str(value)
            if len(text) > MAX_CELL_CHARACTERS:
                raise DatasetError("cell_too_large", "A cell exceeds the maximum supported length.")
            record[name] = text.strip()
        return record

    def _inspect(self, path):
        iterator = self._iter_rows(path)
        sample = []
        count = 0
        for _, row in iterator:
            count += 1
            if count <= 100:
                sample.append(row)
        if count == 0:
            raise DatasetError("empty_dataset", "Dataset contains no data rows.")
        return list(sample[0].keys()), sample, count

    @staticmethod
    def _infer_column_type(name, rows):
        non_empty = [row[name] for row in rows if row.get(name, "").strip()]
        if not non_empty:
            return "empty"
        types = {_column_type(value) for value in non_empty}
        return next(iter(types)) if len(types) == 1 else "mixed"

    def import_dataset(
        self,
        preview_id,
        filename,
        profile,
        mappings,
        duplicate_policy,
        invalid_policy,
        replace_dataset_id=None,
        replace_existing=False,
    ):
        if profile not in ("marketing", "clinic", "both"):
            raise DatasetError("invalid_profile", "Profile must be marketing, clinic, or both.")
        if duplicate_policy not in ("keep", "skip", "reject"):
            raise DatasetError("invalid_duplicate_policy", "Choose keep, skip, or reject for duplicate rows.")
        if invalid_policy not in ("reject", "skip"):
            raise DatasetError("invalid_invalid_policy", "Choose reject or skip for invalid rows.")
        if not isinstance(mappings, dict) or not mappings.get("date"):
            raise DatasetError("date_mapping_required", "Map a source column to the date role.")
        unknown = set(mappings) - set(ROLES)
        if unknown or any(not isinstance(value, str) or not value.strip() for value in mappings.values()):
            raise DatasetError("invalid_mapping", "Column mappings contain an unknown role or invalid column.")
        if len(set(mappings.values())) != len(mappings.values()):
            raise DatasetError("duplicate_mapping", "Map each source column to at most one role.")

        path = self._stage_path(preview_id)
        columns, _, source_row_count = self._inspect(path)
        if any(column not in columns for column in mappings.values()):
            raise DatasetError("invalid_mapping", "One or more mapped columns are absent from this dataset.")
        if profile == "both" and "industry" not in mappings:
            raise DatasetError(
                "industry_mapping_required",
                "Map the industry column to split this file into Marketing Agency and Hair Transplant Clinic datasets.",
            )
        if profile == "both" and replace_dataset_id:
            raise DatasetError(
                "invalid_replacement",
                "Use exact-file replacement when importing both industry profiles.",
            )

        digest = hashlib.sha256(path.read_bytes()).hexdigest()
        profiles = ("marketing", "clinic") if profile == "both" else (profile,)
        dataset_ids = {item: uuid.uuid4().hex for item in profiles}
        stats = {
            item: {
                "invalid": [],
                "duplicates": 0,
                "excluded": 0,
                "accepted": 0,
                "seen_hashes": set(),
                "warnings": [],
                "first_date": None,
                "last_date": None,
                "active": False,
            }
            for item in profiles
        }
        error_samples = []

        with self._connection() as connection:
            existing = {
                item: connection.execute(
                    "SELECT dataset_id, active FROM datasets WHERE profile = ? AND file_sha256 = ?",
                    (item, digest),
                ).fetchone()
                for item in profiles
            }
            if replace_dataset_id:
                replaced = self.get_dataset(replace_dataset_id)
                if replaced["profile"] != profile:
                    raise DatasetError(
                        "replacement_profile_mismatch",
                        "A replacement dataset must use the same industry profile.",
                    )
                stats[profile]["active"] = replaced["active"]
            for item, previous in existing.items():
                if previous is not None:
                    if not replace_existing and previous["dataset_id"] != replace_dataset_id:
                        raise DatasetError(
                            "dataset_already_imported",
                            "This exact file is already imported for this profile. Choose exact-file replacement to safely retry it.",
                            409,
                        )
                    stats[item]["active"] = bool(previous["active"])

            connection.execute("BEGIN")
            if replace_dataset_id and not any(
                row is not None and row["dataset_id"] == replace_dataset_id
                for row in existing.values()
            ):
                connection.execute(
                    "DELETE FROM datasets WHERE dataset_id = ?",
                    (replace_dataset_id,),
                )
            for item in profiles:
                previous = existing[item]
                if previous is not None:
                    connection.execute(
                        "DELETE FROM datasets WHERE dataset_id = ?",
                        (previous["dataset_id"],),
                    )
                connection.execute(
                    """INSERT INTO datasets
                       (dataset_id, filename, profile, file_sha256, row_count,
                        invalid_rows, duplicate_rows, excluded_rows, mappings_json,
                        warnings_json, active)
                       VALUES (?, ?, ?, ?, 0, 0, 0, 0, ?, '[]', ?)""",
                    (
                        dataset_ids[item],
                        self._safe_filename(filename),
                        item,
                        digest,
                        json.dumps(mappings),
                        int(stats[item]["active"]),
                    ),
                )

            insert_buffers = {item: [] for item in profiles}
            for row_number, row in self._iter_rows(path):
                row_profile = (
                    self._profile_from_industry(row.get(mappings["industry"]))
                    if "industry" in mappings
                    else None
                )
                if (
                    len(profiles) == 1
                    and "industry" in mappings
                    and row_profile != profiles[0]
                ):
                    stats[profiles[0]]["excluded"] += 1
                    continue
                if len(profiles) == 2 and row_profile not in profiles:
                    for item in profiles:
                        stats[item]["invalid"].append(
                            {
                                "row": row_number,
                                "reason": "industry must identify Marketing Agency or Hair Transplant Clinic",
                            }
                        )
                    if invalid_policy == "reject" and len(error_samples) < 20:
                        error_samples.append(
                            {
                                "row": row_number,
                                "reason": "industry must identify Marketing Agency or Hair Transplant Clinic",
                            }
                        )
                    continue
                if len(profiles) == 2:
                    for item in profiles:
                        if item != row_profile:
                            stats[item]["excluded"] += 1
                try:
                    mapped = self._map_row(row, mappings)
                except ValueError as error:
                    matched_profiles = (row_profile,) if row_profile in profiles else profiles
                    for item in matched_profiles:
                        stats[item]["invalid"].append(
                            {"row": row_number, "reason": str(error)}
                        )
                    if invalid_policy == "reject" and len(error_samples) < 20:
                        error_samples.append(
                            {"row": row_number, "reason": str(error)}
                        )
                    continue

                target_profiles = (row_profile,) if row_profile else profiles
                row_hash = hashlib.sha256(
                    json.dumps(row, sort_keys=True, ensure_ascii=False).encode("utf-8")
                ).hexdigest()
                for item in target_profiles:
                    state = stats[item]
                    state["first_date"] = min(state["first_date"], mapped["date"]) if state["first_date"] else mapped["date"]
                    state["last_date"] = max(state["last_date"], mapped["date"]) if state["last_date"] else mapped["date"]
                    row_dataset_id = dataset_ids[item]
                    duplicate = row_hash in state["seen_hashes"]
                    if duplicate:
                        state["duplicates"] += 1
                        if duplicate_policy == "reject" and len(error_samples) < 20:
                            error_samples.append(
                                {"row": row_number, "reason": "duplicate source row"}
                            )
                        if duplicate_policy == "skip":
                            continue
                    state["seen_hashes"].add(row_hash)
                    state["accepted"] += 1
                    insert_buffers[item].append(
                        (
                            row_dataset_id,
                            row_number,
                            row_hash,
                            json.dumps(mapped, ensure_ascii=False),
                        )
                    )
                    if len(insert_buffers[item]) >= 1000:
                        connection.executemany(
                            "INSERT INTO dataset_rows VALUES (?, ?, ?, ?)",
                            insert_buffers[item],
                        )
                        insert_buffers[item].clear()

            if error_samples and (
                invalid_policy == "reject" or duplicate_policy == "reject"
            ):
                connection.rollback()
                error_count = sum(len(state["invalid"]) for state in stats.values())
                duplicate_count = sum(state["duplicates"] for state in stats.values())
                if duplicate_policy == "reject" and duplicate_count:
                    code = "duplicates_present"
                    message = "Import stopped because duplicate source rows were found."
                else:
                    code = "invalid_rows_present"
                    message = (
                        "Import stopped: {} invalid row(s). Review the mapping and row errors before retrying."
                    ).format(error_count)
                raise DatasetError(
                    code,
                    message,
                    details={"errors": error_samples, "error_count": max(error_count, duplicate_count)},
                )

            for item in profiles:
                state = stats[item]
                if insert_buffers[item]:
                    connection.executemany(
                        "INSERT INTO dataset_rows VALUES (?, ?, ?, ?)",
                        insert_buffers[item],
                    )
                if state["invalid"]:
                    state["warnings"].append(
                        "{} invalid row(s) skipped by explicit user choice.".format(len(state["invalid"]))
                    )
                if state["duplicates"] and duplicate_policy == "skip":
                    state["warnings"].append(
                        "{} duplicate row(s) skipped by explicit user choice.".format(state["duplicates"])
                    )
                if state["excluded"]:
                    state["warnings"].append(
                        "{} rows belonging to the other industry profile were excluded.".format(state["excluded"])
                    )
                connection.execute(
                    """UPDATE datasets SET row_count = ?, invalid_rows = ?,
                       duplicate_rows = ?, excluded_rows = ?, warnings_json = ?,
                       first_date = ?, last_date = ? WHERE dataset_id = ?""",
                    (
                        state["accepted"],
                        len(state["invalid"]),
                        state["duplicates"],
                        state["excluded"],
                        json.dumps(state["warnings"]),
                        state["first_date"],
                        state["last_date"],
                        dataset_ids[item],
                    ),
                )

        path.unlink(missing_ok=True)
        results = []
        for item in profiles:
            result = self.get_dataset(dataset_ids[item])
            result["import_errors"] = stats[item]["invalid"][:100]
            result["import_errors_truncated"] = len(stats[item]["invalid"]) > 100
            results.append(result)
        if profile != "both":
            return results[0]
        return {
            "datasets": results,
            "source_row_count": source_row_count,
            "successful_rows": sum(item["row_count"] for item in results),
            "invalid_rows": sum(item["invalid_rows"] for item in results),
            "duplicate_rows": sum(item["duplicate_rows"] for item in results),
        }

    @staticmethod
    def _profile_from_industry(value):
        normalized = re.sub(r"[^a-z0-9]+", "", str(value or "").casefold())
        if normalized in ("marketingagency", "marketing", "agency"):
            return "marketing"
        if normalized in ("hairtransplantclinic", "clinic"):
            return "clinic"
        return None

    @staticmethod
    def _map_row(row, mappings):
        if any(column not in row for column in mappings.values()):
            raise ValueError("mapped column no longer exists in the source")
        values = {}
        for role, column in mappings.items():
            raw = row[column]
            kind = ROLES[role]
            if kind == "date":
                values[role] = (
                    _parse_date(raw)
                    if role == "date" or str(raw or "").strip()
                    else None
                )
            elif kind == "number":
                values[role] = _parse_number(raw)
            else:
                values[role] = raw.strip() if raw is not None else None
        if not values.get("date"):
            raise ValueError("date is required")
        return values

    def list_datasets(self, profile=None):
        with self._connection() as connection:
            query = "SELECT * FROM datasets"
            args = ()
            if profile:
                query += " WHERE profile = ?"
                args = (profile,)
            query += " ORDER BY imported_at DESC, dataset_id"
            return [self._dataset_dict(row) for row in connection.execute(query, args)]

    def get_dataset(self, dataset_id):
        if not isinstance(dataset_id, str) or not re.fullmatch(r"[a-f0-9]{32}", dataset_id):
            raise DatasetError("dataset_not_found", "Dataset does not exist.", 404)
        with self._connection() as connection:
            row = connection.execute(
                "SELECT * FROM datasets WHERE dataset_id = ?", (dataset_id,)
            ).fetchone()
        if row is None:
            raise DatasetError("dataset_not_found", "Dataset does not exist.", 404)
        return self._dataset_dict(row)

    @staticmethod
    def _dataset_dict(row):
        return {
            "dataset_id": row["dataset_id"],
            "filename": row["filename"],
            "profile": row["profile"],
            "imported_at": row["imported_at"],
            "row_count": row["row_count"],
            "invalid_rows": row["invalid_rows"],
            "duplicate_rows": row["duplicate_rows"],
            "excluded_rows": row["excluded_rows"],
            "mappings": json.loads(row["mappings_json"]),
            "warnings": json.loads(row["warnings_json"]),
            "active": bool(row["active"]),
            "first_date": row["first_date"],
            "last_date": row["last_date"],
        }

    def activate(self, dataset_id):
        dataset = self.get_dataset(dataset_id)
        with self._connection() as connection:
            connection.execute("UPDATE datasets SET active = 0 WHERE profile = ?", (dataset["profile"],))
            connection.execute("UPDATE datasets SET active = 1 WHERE dataset_id = ?", (dataset_id,))
        return self.get_dataset(dataset_id)

    def delete(self, dataset_id):
        dataset = self.get_dataset(dataset_id)
        with self._connection() as connection:
            connection.execute("DELETE FROM datasets WHERE dataset_id = ?", (dataset_id,))
        return dataset

    def analytics(
        self,
        dataset_id,
        start_date=None,
        end_date=None,
        group_by="month",
        filters=None,
    ):
        dataset = self.get_dataset(dataset_id)
        if group_by not in GROUPS:
            raise DatasetError("invalid_group_by", "Unsupported grouping dimension.")
        if group_by in ("source", "campaign", "region", "service", "status") and group_by not in dataset["mappings"]:
            raise DatasetError(
                "group_by_unavailable",
                "The requested grouping column was not mapped for this dataset.",
            )
        for bound in (start_date, end_date):
            if bound:
                try:
                    _parse_date(bound)
                except ValueError as error:
                    raise DatasetError("invalid_date_filter", str(error)) from error
        if start_date and end_date and start_date > end_date:
            raise DatasetError("invalid_date_range", "Start date must not be after end date.")
        filters = filters or {}
        if not isinstance(filters, dict) or len(filters) > 10:
            raise DatasetError("invalid_filters", "At most ten categorical filters are supported.")
        for field, value in filters.items():
            if (
                field not in ("source", "campaign", "region", "service", "status")
                or field not in dataset["mappings"]
                or not isinstance(value, str)
                or len(value) > 255
            ):
                raise DatasetError("invalid_filters", "Filters must target mapped categorical columns.")

        with self._connect() as connection:
            records = connection.execute(
                "SELECT values_json FROM dataset_rows WHERE dataset_id = ? ORDER BY row_number",
                (dataset_id,),
            )
            totals = self._empty_totals()
            groups = {}
            for row in records:
                value = json.loads(row["values_json"])
                event_date = value["date"]
                if start_date and event_date < start_date:
                    continue
                if end_date and event_date > end_date:
                    continue
                if any(
                    (
                        "(missing)"
                        if not value.get(field)
                        else value.get(field)
                    )
                    != expected
                    for field, expected in filters.items()
                ):
                    continue
                totals["records"] += 1
                for measure in (
                    "revenue", "spend", "delivery_cost", "contribution",
                    "lead_score", "contacted", "qualified",
                    "consultation_booked", "consultation_completed",
                    "surgery_booked", "surgery_completed", "cancelled",
                    "days_to_first_contact",
                ):
                    if value.get(measure) is not None:
                        totals[measure] += value[measure]
                        totals[measure + "_count"] += 1
                if self._is_converted(value):
                    totals["converted"] += 1
                key = self._group_key(group_by, value)
                group = groups.setdefault(key, self._empty_totals())
                group["records"] += 1
                for measure in (
                    "revenue", "spend", "delivery_cost", "contribution",
                    "lead_score", "contacted", "qualified",
                    "consultation_booked", "consultation_completed",
                    "surgery_booked", "surgery_completed", "cancelled",
                    "days_to_first_contact",
                ):
                    if value.get(measure) is not None:
                        group[measure] += value[measure]
                        group[measure + "_count"] += 1
                if self._is_converted(value):
                    group["converted"] += 1

        def finish(item):
            revenue = round(item["revenue"], 2) if item["revenue_count"] else None
            spend = round(item["spend"], 2) if item["spend_count"] else None
            delivery_cost = (
                round(item["delivery_cost"], 2)
                if item["delivery_cost_count"]
                else None
            )
            contribution = (
                round(item["contribution"], 2)
                if item["contribution_count"]
                else None
            )
            return {
                "records": item["records"],
                "revenue": revenue,
                "spend": spend,
                "delivery_cost": delivery_cost,
                "contribution": contribution,
                "lead_score": item["lead_score"] / item["lead_score_count"] if item["lead_score_count"] else None,
                "contacted": item["contacted"] if item["contacted_count"] else None,
                "qualified": item["qualified"] if item["qualified_count"] else None,
                "converted": item["converted"] if "converted" in dataset["mappings"] or "status" in dataset["mappings"] or "surgery_completed" in dataset["mappings"] else None,
                "conversion_rate": (
                    item["converted"] / item["records"]
                    if item["records"] and ("converted" in dataset["mappings"] or "status" in dataset["mappings"] or "surgery_completed" in dataset["mappings"])
                    else None
                ),
                "cost_per_lead": spend / item["records"] if spend is not None and item["records"] else None,
                "roas": revenue / spend if revenue is not None and spend not in (None, 0) else None,
                "revenue_less_spend": round(revenue - spend, 2) if revenue is not None and spend is not None else None,
                "marketing_roi": (
                    (revenue - spend) / spend
                    if revenue is not None and spend not in (None, 0)
                    else None
                ),
                "consultation_booked": item["consultation_booked"] if item["consultation_booked_count"] else None,
                "consultation_completed": item["consultation_completed"] if item["consultation_completed_count"] else None,
                "surgery_booked": item["surgery_booked"] if item["surgery_booked_count"] else None,
                "surgery_completed": item["surgery_completed"] if item["surgery_completed_count"] else None,
                "cancelled": item["cancelled"] if item["cancelled_count"] else None,
                "days_to_first_contact": item["days_to_first_contact"] / item["days_to_first_contact_count"] if item["days_to_first_contact_count"] else None,
            }

        return {
            "dataset": dataset,
            "filters": {
                "start_date": start_date,
                "end_date": end_date,
                "categories": filters,
            },
            "group_by": group_by,
            "totals": finish(totals),
            "groups": [{"key": key, **finish(value)} for key, value in sorted(groups.items())],
            "metric_definitions": {
                "conversion_rate": "Converted records / records, where status is a recognized converted outcome or surgery_completed is positive.",
                "cost_per_lead": "Mapped spend / filtered record count.",
                "roas": "Mapped revenue / mapped spend; unavailable when either field is unmapped or spend is zero.",
                "marketing_roi": "(Mapped revenue - mapped spend) / mapped spend. This is a simple aggregate ratio, not causal lift or attributable return.",
                "revenue_less_spend": "Mapped revenue minus mapped spend; not net profit because other costs may be absent.",
            },
        }

    @staticmethod
    def _empty_totals():
        totals = {"records": 0, "converted": 0}
        for key in (
            "revenue", "spend", "delivery_cost", "contribution", "lead_score",
            "contacted", "qualified", "consultation_booked",
            "consultation_completed", "surgery_booked", "surgery_completed",
            "cancelled", "days_to_first_contact",
        ):
            totals[key] = 0.0
            totals[key + "_count"] = 0
        return totals

    @staticmethod
    def _is_converted(row):
        explicit = row.get("converted")
        if explicit is not None:
            return explicit > 0
        status = str(row.get("status") or "").casefold().strip()
        positive_status = status in {"converted", "won", "customer", "acquired", "surgery completed", "closed won"}
        surgery_count = row.get("surgery_completed")
        return positive_status or (surgery_count is not None and surgery_count > 0)

    @staticmethod
    def _group_key(group_by, row):
        if group_by == "month":
            return row["date"][:7]
        if group_by == "year":
            return row["date"][:4]
        return str(row.get(group_by) or "(missing)")

    def export(
        self,
        dataset_id,
        group_by="month",
        start_date=None,
        end_date=None,
        filters=None,
    ):
        result = self.analytics(dataset_id, start_date, end_date, group_by, filters)
        return result

    def calculate(
        self,
        dataset_id,
        expression,
        start_date=None,
        end_date=None,
        filters=None,
    ):
        if not isinstance(expression, str) or not expression.strip() or len(expression) > 200:
            raise DatasetError("invalid_expression", "Expression must contain at most 200 characters.")
        result = self.analytics(
            dataset_id,
            start_date,
            end_date,
            "month",
            filters,
        )
        variables = {
            key: value
            for key, value in result["totals"].items()
            if isinstance(value, (int, float)) and value is not None
        }
        try:
            tree = ast.parse(expression, mode="eval")
            if sum(1 for _ in ast.walk(tree)) > 64:
                raise ValueError("Expression is too complex")
            value = self._evaluate_expression(tree.body, variables)
            if not math.isfinite(value):
                raise ValueError("Calculated result is not finite")
        except (SyntaxError, ValueError, ZeroDivisionError, OverflowError) as error:
            raise DatasetError(
                "unsafe_or_unavailable_expression",
                "Expression is invalid, uses unavailable measures, or divides by zero.",
            ) from error
        return {
            "dataset_id": dataset_id,
            "expression": expression,
            "value": value,
            "available": True,
            "filters": result["filters"],
            "variables": variables,
        }

    @classmethod
    def _evaluate_expression(cls, node, variables):
        if isinstance(node, ast.Constant) and isinstance(node.value, (int, float)):
            return float(node.value)
        if isinstance(node, ast.Name):
            if node.id not in variables:
                raise ValueError("Unknown or unavailable measure")
            return float(variables[node.id])
        if isinstance(node, ast.UnaryOp) and isinstance(node.op, (ast.UAdd, ast.USub)):
            operand = cls._evaluate_expression(node.operand, variables)
            return operand if isinstance(node.op, ast.UAdd) else -operand
        if isinstance(node, ast.BinOp) and isinstance(node.op, (ast.Add, ast.Sub, ast.Mult, ast.Div)):
            left = cls._evaluate_expression(node.left, variables)
            right = cls._evaluate_expression(node.right, variables)
            if isinstance(node.op, ast.Add):
                return left + right
            if isinstance(node.op, ast.Sub):
                return left - right
            if isinstance(node.op, ast.Mult):
                return left * right
            if right == 0:
                raise ZeroDivisionError
            return left / right
        raise ValueError("Unsupported expression syntax")

    @staticmethod
    def _safe_filename(filename):
        base = str(filename or "dataset").replace("\\", "/").split("/")[-1]
        base = "".join(char for char in base if char.isprintable() and char not in "\r\n")
        return base[:255] or "dataset"

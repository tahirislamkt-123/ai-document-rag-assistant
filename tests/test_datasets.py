import io
import tempfile
import unittest
from pathlib import Path

from openpyxl import Workbook

from backend.api.datasets import DatasetError, DatasetStore


class DatasetStoreTests(unittest.TestCase):
    def setUp(self):
        self.temporary = tempfile.TemporaryDirectory()
        self.store = DatasetStore(
            Path(self.temporary.name) / "data",
            max_upload_bytes=5 * 1024 * 1024,
            max_rows=25000,
        )
        self.csv_bytes = (
            "date,source,campaign,revenue,spend,status\n"
            "2024-01-03,Search,Winter,1200,100,converted\n"
            "2024-01-14,Referral,Partner,900,20,new\n"
            "2024-02-02,Search,Winter,800,80,won\n"
        ).encode()

    def tearDown(self):
        self.temporary.cleanup()

    def preview(self, content=None, filename="sample.csv"):
        return self.store.stage_upload(
            filename,
            self.csv_bytes if content is None else content,
        )

    @staticmethod
    def mappings():
        return {
            "date": "date",
            "source": "source",
            "campaign": "campaign",
            "revenue": "revenue",
            "spend": "spend",
            "status": "status",
        }

    def import_preview(self, preview, duplicate="keep", invalid="reject"):
        return self.store.import_dataset(
            preview["preview_id"],
            preview["filename"],
            "marketing",
            self.mappings(),
            duplicate,
            invalid,
        )

    def test_preview_maps_and_persists_deterministic_analytics(self):
        preview = self.preview()
        self.assertEqual(preview["row_count"], 3)
        self.assertEqual(
            next(item for item in preview["columns"] if item["name"] == "date")[
                "suggested_role"
            ],
            "date",
        )

        dataset = self.import_preview(preview)
        self.assertEqual(dataset["row_count"], 3)
        self.assertEqual(dataset["first_date"], "2024-01-03")
        self.assertEqual(dataset["last_date"], "2024-02-02")

        result = self.store.analytics(dataset["dataset_id"], group_by="month")
        self.assertEqual(result["totals"]["records"], 3)
        self.assertEqual(result["totals"]["revenue"], 2900.0)
        self.assertEqual(result["totals"]["spend"], 200.0)
        self.assertEqual(result["totals"]["converted"], 2)
        self.assertEqual(result["totals"]["conversion_rate"], 2 / 3)
        self.assertEqual(len(result["groups"]), 2)
        self.assertEqual(result["groups"][0]["key"], "2024-01")

        self.store.activate(dataset["dataset_id"])
        self.assertTrue(self.store.get_dataset(dataset["dataset_id"])["active"])
        self.assertEqual(len(self.store.list_datasets("marketing")), 1)

    def test_invalid_rows_require_explicit_skip_and_are_reported(self):
        content = (
            "date,source,campaign,revenue,spend,status\n"
            "2024-01-03,Search,Winter,1200,100,converted\n"
            "not-a-date,Referral,Partner,900,20,new\n"
        ).encode()
        preview = self.preview(content)
        with self.assertRaises(DatasetError) as error:
            self.import_preview(preview)
        self.assertEqual(error.exception.code, "invalid_rows_present")

        preview = self.preview(content)
        dataset = self.import_preview(preview, invalid="skip")
        self.assertEqual(dataset["row_count"], 1)
        self.assertEqual(dataset["invalid_rows"], 1)
        self.assertEqual(dataset["import_errors"][0]["row"], 3)

    def test_numeric_month_mapped_as_event_date_returns_row_specific_error(self):
        preview = self.preview(
            b"lead_id,industry,lead_date,month,revenue_gbp\n"
            b"MKT-1,Marketing Agency,2024-01-03,1,125.50\n",
            "leads.csv",
        )
        with self.assertRaises(DatasetError) as error:
            self.store.import_dataset(
                preview["preview_id"],
                preview["filename"],
                "marketing",
                {"date": "month", "revenue": "revenue_gbp"},
                "reject",
                "reject",
            )
        self.assertEqual(error.exception.code, "invalid_rows_present")
        self.assertEqual(
            error.exception.details["errors"],
            [{"row": 2, "reason": "date must use ISO, YYYY/MM/DD, or US month/day format"}],
        )

    def test_duplicate_rows_are_never_silently_discarded(self):
        content = (
            "date,source,campaign,revenue,spend,status\n"
            "2024-01-03,Search,Winter,1200,100,converted\n"
            "2024-01-03,Search,Winter,1200,100,converted\n"
        ).encode()
        preview = self.preview(content)
        with self.assertRaises(DatasetError) as error:
            self.import_preview(preview, duplicate="reject")
        self.assertEqual(error.exception.code, "duplicates_present")

        preview = self.preview(content)
        dataset = self.import_preview(preview, duplicate="skip")
        self.assertEqual(dataset["row_count"], 1)
        self.assertEqual(dataset["duplicate_rows"], 1)

    def test_identical_dataset_reimport_is_rejected(self):
        self.import_preview(self.preview())
        with self.assertRaises(DatasetError) as error:
            self.import_preview(self.preview())
        self.assertEqual(error.exception.code, "dataset_already_imported")

    def test_replacement_is_atomic_and_preserves_active_dataset_on_failure(self):
        original = self.import_preview(self.preview())
        self.store.activate(original["dataset_id"])
        invalid = self.preview(
            b"date,source,campaign,revenue,spend,status\n"
            b"invalid,Search,Winter,1200,100,converted\n"
        )
        with self.assertRaises(DatasetError):
            self.store.import_dataset(
                invalid["preview_id"],
                invalid["filename"],
                "marketing",
                self.mappings(),
                "reject",
                "reject",
                original["dataset_id"],
            )
        preserved = self.store.get_dataset(original["dataset_id"])
        self.assertTrue(preserved["active"])
        self.assertEqual(preserved["row_count"], 3)

        replacement = self.preview(
            b"date,source,campaign,revenue,spend,status\n"
            b"2025-01-03,Search,Spring,1400,120,won\n",
            "replacement.csv",
        )
        updated = self.store.import_dataset(
            replacement["preview_id"],
            replacement["filename"],
            "marketing",
            self.mappings(),
            "reject",
            "reject",
            original["dataset_id"],
        )
        self.assertNotEqual(updated["dataset_id"], original["dataset_id"])
        self.assertTrue(updated["active"])
        self.assertEqual(updated["row_count"], 1)
        self.assertEqual(len(self.store.list_datasets("marketing")), 1)

    def test_unsafe_calculated_expressions_and_zero_division_fail_closed(self):
        dataset = self.import_preview(self.preview())
        dataset_id = dataset["dataset_id"]
        calculated = self.store.calculate(dataset_id, "revenue / spend")
        self.assertEqual(calculated["value"], 14.5)
        for expression in (
            "__import__('os').system('echo unsafe')",
            "revenue ** 2",
            "revenue / (spend - 200)",
            "unknown_measure + 1",
        ):
            with self.subTest(expression=expression):
                with self.assertRaises(DatasetError):
                    self.store.calculate(dataset_id, expression)

    def test_csv_validation_rejects_bad_encoding_and_duplicate_headers(self):
        with self.assertRaises(DatasetError) as encoding_error:
            self.preview(b"\xff\xfeinvalid", "bad.csv")
        self.assertEqual(encoding_error.exception.code, "unsupported_encoding")
        with self.assertRaises(DatasetError) as header_error:
            self.preview(b"date,Date\n2024-01-01,2024-01-02", "headers.csv")
        self.assertEqual(header_error.exception.code, "duplicate_headers")

    def test_xlsx_preview_and_import(self):
        workbook = Workbook()
        sheet = workbook.active
        sheet.append(["date", "source", "revenue", "spend", "status"])
        sheet.append(["2024-01-01", "Search", 100, 25, "converted"])
        output = io.BytesIO()
        workbook.save(output)
        preview = self.preview(output.getvalue(), "sample.xlsx")
        mappings = {
            "date": "date",
            "source": "source",
            "revenue": "revenue",
            "spend": "spend",
            "status": "status",
        }
        dataset = self.store.import_dataset(
            preview["preview_id"],
            preview["filename"],
            "marketing",
            mappings,
            "keep",
            "reject",
        )
        self.assertEqual(dataset["row_count"], 1)
        self.assertEqual(
            self.store.analytics(dataset["dataset_id"])["totals"]["revenue"],
            100.0,
        )

    def test_corrupt_xlsx_is_rejected(self):
        with self.assertRaises(DatasetError) as error:
            self.preview(b"PK\x03\x04not-a-workbook", "corrupt.xlsx")
        self.assertEqual(error.exception.code, "invalid_xlsx")

    def test_invalid_mappings_and_groupings_are_rejected(self):
        preview = self.preview()
        with self.assertRaises(DatasetError):
            self.store.import_dataset(
                preview["preview_id"],
                preview["filename"],
                "marketing",
                {"date": "unknown"},
                "keep",
                "reject",
            )
        dataset = self.import_preview(self.preview())
        with self.assertRaises(DatasetError):
            self.store.analytics(dataset["dataset_id"], group_by="__import__")

    def test_twenty_thousand_synthetic_rows_reconcile_to_independent_totals(self):
        row_count = 20000
        lines = ["date,source,revenue,spend,status"]
        expected_revenue = 0
        expected_spend = 0
        expected_converted = 0
        for index in range(1, row_count + 1):
            year = 2006 + ((index - 1) % 20)
            month = ((index - 1) % 12) + 1
            revenue = index * 10
            converted = index % 3 == 0
            lines.append(
                "{:04d}-{:02d}-15,Source {},{},{},{}".format(
                    year,
                    month,
                    index % 8,
                    revenue,
                    index * 5,
                    "converted" if converted else "new",
                )
            )
            expected_revenue += revenue
            expected_spend += index * 5
            expected_converted += int(converted)

        preview = self.preview(
            ("\n".join(lines) + "\n").encode(),
            "synthetic-20000.csv",
        )
        self.assertEqual(preview["row_count"], row_count)
        mappings = {
            "date": "date",
            "source": "source",
            "revenue": "revenue",
            "spend": "spend",
            "status": "status",
        }
        imported = self.store.import_dataset(
            preview["preview_id"],
            preview["filename"],
            "marketing",
            mappings,
            "reject",
            "reject",
        )
        report = self.store.analytics(imported["dataset_id"], group_by="year")
        self.assertEqual(report["totals"]["records"], row_count)
        self.assertEqual(report["totals"]["revenue"], expected_revenue)
        self.assertEqual(report["totals"]["spend"], expected_spend)
        self.assertEqual(report["totals"]["converted"], expected_converted)
        self.assertEqual(len(report["groups"]), 20)

    def test_twenty_thousand_business_leads_split_and_replace_with_optional_blanks(self):
        headers = [
            "lead_id", "industry", "lead_date", "year", "month", "region",
            "lead_source", "campaign_id", "service_interest", "lead_score",
            "lead_stage", "contacted_flag", "qualified_flag",
            "consultation_or_meeting_booked_flag",
            "consultation_or_meeting_completed_flag", "converted_flag",
            "conversion_type", "conversion_date", "marketing_cost_gbp",
            "revenue_gbp", "delivery_or_procedure_cost_gbp", "contribution_gbp",
            "days_to_first_contact", "data_origin",
        ]
        lines = [",".join(headers)]
        expected = {
            "marketing": {"records": 0, "revenue": 0, "spend": 0, "contribution": 0, "converted": 0},
            "clinic": {"records": 0, "revenue": 0, "spend": 0, "contribution": 0, "converted": 0},
        }
        global_index = 0
        for profile in ("marketing", "clinic"):
            for index in range(1, 10001):
                global_index += 1
                industry = "Marketing Agency" if profile == "marketing" else "Hair Transplant Clinic"
                year = 2006 + ((index - 1) % 20)
                month = ((index - 1) % 12) + 1
                revenue = global_index * 0.01
                spend = global_index * 0.02
                contribution = revenue - spend
                converted = int(global_index % 4 == 0)
                conversion_date = "" if global_index % 5 else "{:04d}-{:02d}-20".format(year, month)
                days_to_contact = "" if global_index % 3 else str(global_index % 20)
                values = [
                    "LEAD-{:05d}".format(global_index), industry,
                    "{:04d}-{:02d}-15".format(year, month), str(year), str(month),
                    "Region {}".format(global_index % 5), "Source {}".format(global_index % 4),
                    "CMP-{:03d}".format(global_index % 12), "Service {}".format(global_index % 6),
                    str(global_index % 100), "Converted" if converted else "New",
                    str(int(global_index % 2 == 0)), str(int(global_index % 3 == 0)),
                    str(int(global_index % 5 == 0)), str(int(global_index % 7 == 0)),
                    str(converted), "Contract" if profile == "marketing" else "Procedure",
                    conversion_date, "{:.2f}".format(spend), "{:.2f}".format(revenue),
                    "{:.2f}".format(global_index * 0.005), "{:.2f}".format(contribution),
                    days_to_contact, "SYNTHETIC_DEMO_NOT_REAL",
                ]
                lines.append(",".join(values))
                summary = expected[profile]
                summary["records"] += 1
                summary["revenue"] += int(round(revenue * 100))
                summary["spend"] += int(round(spend * 100))
                summary["contribution"] += int(round(contribution * 100))
                summary["converted"] += converted

        content = ("\n".join(lines) + "\n").encode()
        mappings = {
            "lead_id": "lead_id",
            "industry": "industry",
            "date": "lead_date",
            "calendar_year": "year",
            "calendar_month": "month",
            "region": "region",
            "source": "lead_source",
            "campaign": "campaign_id",
            "service": "service_interest",
            "lead_score": "lead_score",
            "status": "lead_stage",
            "contacted": "contacted_flag",
            "qualified": "qualified_flag",
            "consultation_booked": "consultation_or_meeting_booked_flag",
            "consultation_completed": "consultation_or_meeting_completed_flag",
            "converted": "converted_flag",
            "conversion_type": "conversion_type",
            "conversion_date": "conversion_date",
            "spend": "marketing_cost_gbp",
            "revenue": "revenue_gbp",
            "delivery_cost": "delivery_or_procedure_cost_gbp",
            "contribution": "contribution_gbp",
            "days_to_first_contact": "days_to_first_contact",
            "data_origin": "data_origin",
        }
        preview = self.preview(content, "rag_business_leads_2006_2025_20000.csv")
        self.assertEqual(preview["row_count"], 20000)
        self.assertEqual(
            next(column for column in preview["columns"] if column["name"] == "lead_date")["suggested_role"],
            "date",
        )
        self.assertEqual(
            next(column for column in preview["columns"] if column["name"] == "revenue_gbp")["suggested_role"],
            "revenue",
        )
        imported = self.store.import_dataset(
            preview["preview_id"], preview["filename"], "both", mappings, "reject", "reject"
        )
        self.assertEqual(imported["source_row_count"], 20000)
        self.assertEqual(imported["successful_rows"], 20000)
        self.assertEqual(imported["invalid_rows"], 0)
        self.assertEqual(imported["duplicate_rows"], 0)
        datasets = {dataset["profile"]: dataset for dataset in imported["datasets"]}
        self.assertEqual(set(datasets), {"marketing", "clinic"})
        self.assertEqual(len(self.store.list_datasets()), 2)

        for profile in ("marketing", "clinic"):
            dataset = datasets[profile]
            self.assertEqual(dataset["row_count"], 10000)
            self.assertEqual(dataset["invalid_rows"], 0)
            self.assertEqual(dataset["excluded_rows"], 10000)
            report = self.store.analytics(dataset["dataset_id"], group_by="year")
            totals = report["totals"]
            self.assertEqual(totals["records"], expected[profile]["records"])
            self.assertEqual(totals["revenue"], expected[profile]["revenue"] / 100)
            self.assertEqual(totals["spend"], expected[profile]["spend"] / 100)
            self.assertEqual(totals["contribution"], expected[profile]["contribution"] / 100)
            self.assertEqual(totals["converted"], expected[profile]["converted"])
            self.assertEqual(len(report["groups"]), 20)
            self.assertEqual(dataset["first_date"], "2006-01-15")
            self.assertEqual(dataset["last_date"], "2025-12-15")

        duplicate_preview = self.preview(content, "rag_business_leads_2006_2025_20000.csv")
        with self.assertRaises(DatasetError) as duplicate:
            self.store.import_dataset(
                duplicate_preview["preview_id"],
                duplicate_preview["filename"],
                "both",
                mappings,
                "reject",
                "reject",
            )
        self.assertEqual(duplicate.exception.code, "dataset_already_imported")

        retry_preview = self.preview(content, "rag_business_leads_2006_2025_20000.csv")
        replaced = self.store.import_dataset(
            retry_preview["preview_id"],
            retry_preview["filename"],
            "both",
            mappings,
            "reject",
            "reject",
            replace_existing=True,
        )
        self.assertEqual(replaced["successful_rows"], 20000)
        self.assertEqual(len(self.store.list_datasets()), 2)


if __name__ == "__main__":
    unittest.main()

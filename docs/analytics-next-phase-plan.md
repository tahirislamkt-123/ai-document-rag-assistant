# Business analytics next-phase plan

## Current verified state

The first local-only ingestion and analytics slice has now been implemented.
FastAPI stages CSV/XLSX uploads for preview, validates explicit field mappings,
imports accepted rows into `.data/analytics.sqlite3`, and serves deterministic
aggregate analytics and CSV exports. The `/data` UI supports upload, preview,
mapping, import, activation, replacement, deletion, and dataset selection.
The Executive Overview can use aggregates for the active dataset; most other
dashboard routes still use the deterministic synthetic provider.

The existing PDF/RAG system is unchanged in storage design: it supports PDF
upload, document listing, PDF viewing, and document-scoped RAG questions, with
a JSON document manifest, source PDFs, chunk metadata, and per-document FAISS
indexes under `RAG_DATA_DIR` (default `.data/`). The SQLite analytics database
is separate from this RAG data.

The requested `rag_business_leads_2006_2025_20000.csv` and synthetic PDF were
not present in the inspected local test-data directory. Their schema/content
and actual data journey therefore remain unverified. A generated 20,000-row
fixture is used only for regression testing; its reconciled totals do not
represent results from the user's file.

## Goals and non-goals

Build a separate, auditable business-data path that can ingest approved,
synthetic datasets and produce deterministic, reproducible numeric metrics.
Preserve the existing PDF/FAISS/Qwen path; it remains a document retrieval and
explanation feature, not the source of numeric dashboard truth.

The implemented release is an unauthenticated, single-user local prototype.
Do not load real patient data, make clinical decisions, or expose the service
publicly. Public or multi-organization deployment requires authentication,
authorization, tenant isolation, operational controls, and a separate security
review.

The current implementation is intentionally narrower than the target
architecture below: upload/import runs synchronously in a worker thread,
progress and cancellation are not durable, there are no tenant or ownership
checks, SQLite schema setup uses idempotent table creation and additive column
checks rather than a migration framework, and business-specific metrics need
validation against the actual synthetic dataset schema.

## Recommended architecture

Keep the boundaries explicit:

1. **Upload and batch control:** an authenticated API accepts a bounded CSV or
   Excel file and creates an import batch with a stable ID, file hash, profile,
   status, timestamps, and validation summary.
2. **Staging and validation:** parse incrementally into a temporary staging
   area. Validate headers and rows against a versioned schema. Do not publish
   partial data as an active dashboard dataset.
3. **Canonical records:** after preview/confirmation, atomically promote valid
   rows into typed business tables associated with the organization, profile,
   and import batch. Retain source-row identifiers for traceability, not raw
   patient details.
4. **Metrics service:** derive KPIs and time series using versioned,
   deterministic Python/database queries. Define date windows, currency,
   denominators, null handling, and deduplication rules centrally.
5. **Analytics API:** serve typed summaries, trends, funnels, and breakdowns.
   The Next.js dashboard replaces demo data only when it receives a successful
   response; it must show loading, empty, validation, and API error states.
6. **Optional explanations:** a separate LLM layer may explain selected,
   already-computed metrics using a compact evidence payload. It must not
   calculate or silently alter the metrics.

Initial development can use SQLite for a single-user local prototype if
transactional staging and migrations are included. Before multiple users,
concurrent writers, or deployment, move to PostgreSQL with explicit tenant
scoping and database constraints. Keep FAISS document persistence separate;
do not place private PDF content or indexes in business fact tables.

## Dataset discovery and safe ingestion

Before mapping the supplied files, inspect their headers, encodings, sheets,
row counts, date range, data types, missing values, duplicate keys, and
synthetic-data disclaimer. Record findings without copying any private
contents into logs, tests, or documentation. Compare PDF claims with CSV fields
only as a data-quality exercise; neither source should be treated as ground
truth until the dataset contract is confirmed.

CSV/Excel ingestion should:

- Accept only explicitly supported extensions and formats; verify content
  signatures where applicable rather than trusting a filename or browser MIME
  type.
- Use a strict maximum file size, row count, column count, cell length, and
  processing time. Parse CSV incrementally. For XLSX, cap archive expansion,
  workbook/sheet count, shared strings, and cell sizes; reject macro-enabled
  files and formulas unless there is a specific reviewed requirement.
- Require a selected industry profile and a versioned column mapping. Reject
  unknown required fields, ambiguous date formats, invalid encodings, and
  unsupported currencies instead of silently guessing.
- Parse amounts as decimal values, dates into a documented timezone/date
  policy, and identifiers into bounded strings. Preserve original values only
  where required for audit and access-controlled correction.
- Stage rows first and produce a preview containing counts and field-level
  error reasons. Avoid echoing raw cell values in errors or logs. Require an
  explicit user confirmation before promotion.
- Use private temporary directories, restrictive file permissions, generated
  storage names, cleanup on success/failure, and no user-controlled filesystem
  paths. Never execute spreadsheet formulas.
- Neutralize formula-leading values when exporting CSV reports so imported
  cells cannot become spreadsheet formulas.
- Apply request throttling, concurrency limits, timeouts, cancellation, and
  memory/CPU limits before considering larger datasets.

## Validation and deduplication

Validate schema and row semantics separately. Example checks include:

- Required identifiers and event dates are present and parseable.
- Counts are non-negative integers and monetary values are finite decimals.
- Enumerated campaign, channel, lead status, and funnel stage values map to
  approved categories.
- Dates fall within the accepted dataset interval; future dates and
  out-of-window rows are surfaced, not silently discarded.
- Referential checks connect campaign/source values and stage events
  consistently. Clinic stage totals must use documented definitions rather
  than assumed funnel arithmetic.
- Duplicate source rows, invalid rows, and excluded rows receive separate
  counts and stable row references.

Prefer a source-provided immutable record ID scoped to organization and source.
If none exists, define an explicit compound key with the data owner. Hashes of
canonicalized rows can identify exact duplicates but must not be used to merge
similar people automatically. Any fuzzy match should be a separately approved
review workflow, never silent deduplication. Re-imports should be idempotent
using batch identity and source-record keys.

Store validation summaries and rejection reasons without persisting unnecessary
raw personal data. Make import promotion transactional: either the selected
batch is committed and marked active or it remains staged and can be discarded.

## Proposed schema

Use migrations and database constraints from the first persisted analytics
release. A minimal relational model:

- `organizations`: organization ID, display name, timezone, base currency,
  creation metadata.
- `memberships`: organization ID, user ID, role, status. All reads and writes
  must be authorized through the membership.
- `data_sources`: organization ID, source name, industry profile, schema
  version, configured mapping and active state.
- `import_batches`: organization/source IDs, file digest, original safe
  filename, profile, schema version, status (`uploaded`, `validating`,
  `needs_review`, `committing`, `complete`, `failed`, `cancelled`), row
  counters, timestamps, and non-sensitive error summary.
- `lead_records`: organization/source/batch IDs, source record ID, created
  date, channel, campaign, status, and only the approved non-sensitive
  dimensions required by agreed metrics.
- `lead_stage_events` or equivalent normalized stage facts: lead ID, stage,
  event date, outcome, and source event ID. This is preferable when a lead can
  enter or revisit stages; choose a wide snapshot table only if the inspected
  source data represents a single authoritative state.
- `revenue_facts`: organization/source/batch IDs, event date, amount,
  currency, category, and optional source-record ID.
- `marketing_spend_facts`: organization/source/batch IDs, date, channel,
  campaign, amount, and currency.
- `clinic_operational_facts` (only when supported by the synthetic file):
  organization/source/batch IDs, event date, counts or event references for
  consultations, cancellations, and completed surgeries. Keep this
  operational-only; do not store diagnoses, treatment notes, or direct
  identifiers for real patients.
- `metric_definitions`: stable metric key, profile, version, numerator,
  denominator, date basis, and explanatory text.

Every fact must be scoped by organization in the schema and every query.
Enforce uniqueness for organization/source/source-record IDs where available.
Use foreign keys, check constraints, and indexes for organization + event
date, batch ID, campaign/channel, and source keys. Avoid storing CSV rows as an
unvalidated generic JSON blob as the primary analytics model.

The final schema and column mapping are deliberately pending inspection of the
provided CSV and agreement on KPI definitions. These are proposals, not
implemented migrations.

## Historical analytics and KPI definitions

Implement a central metric registry with versioned formulas and documented
inclusion rules. Aggregate by explicit calendar month/year in the
organization's configured timezone. Use half-open date intervals
(`[start, end)`) and one shared date-range implementation for API and UI.
Return totals and time-series values with currency/unit, sample count, metric
version, and range metadata.

Candidate definitions to confirm with stakeholders:

- Revenue: sum of eligible revenue facts in the selected interval.
- Marketing expenditure: sum of spend facts in the same interval and
  currency.
- Net contribution/profit: revenue less only explicitly included costs;
  do not label it profit if operating costs are incomplete.
- Marketing return: choose and document either `(attributed revenue -
  marketing spend) / marketing spend` or attributed revenue divided by spend.
  Avoid calling these interchangeable “ROI” measures.
- Lead conversion: count of leads reaching the named outcome divided by the
  eligible lead cohort, with cohort/date basis stated.
- Customer acquisition cost: eligible acquisition spend divided by newly
  acquired entities under a defined attribution and time window.
- Clinic consultation/surgery conversion: specify cohort, stage completion,
  and whether stages are counted by unique leads or events.
- Revenue per completed surgery: eligible recognized revenue divided by
  completed surgeries, with treatment/payment timing explicitly defined.

Do not derive lifetime value, attribution, retention, or causal lift from
fields that do not support those claims. The current demo assumptions must not
carry over to live metrics. Test month/year boundary behavior, leap years,
currency handling, missing periods, zero denominators, cancellations,
repeated events, and late-arriving corrections.

## Business-specific views

Use one API and shared dashboard components with an explicit `industry_profile`
and metric registry.

- **Marketing agency:** revenue, recognized costs, spend, qualified leads,
  conversion outcomes, CAC, retention, and campaign/channel breakdowns only
  where the source fields support them.
- **Hair transplant clinic:** enquiries, booked/completed consultations,
  surgery bookings/completions, cancellations, operational conversion rates,
  revenue, spend, and source breakdowns. Keep the product operational and
  financial; do not provide diagnosis, treatment recommendations, or clinical
  decision support.

The API should return profile-specific labels and supported metrics, not
invent missing fields. An empty or unsupported metric should be reported as
unavailable with an explanation, not zero.

## Numerical calculations versus LLM explanations

All financial totals, counts, ratios, cohort logic, and time-series values must
be calculated by deterministic tested code or SQL. The LLM should receive only
the selected, authorized metric results and their definitions, date range,
units, and evidence references. Ask it to summarize or explain, not recompute.

Treat imported text as untrusted. Do not execute instructions embedded in
campaign names, notes, CSV cells, PDFs, or retrieved documents. Keep document
RAG answers separate from analytics answers, preserve source provenance, and
label any generated explanation as generated. Include metric IDs, query
version, import batch IDs, and source/date references so a user can audit a
claim. Abstain or return “not enough data” when evidence is missing, stale, or
outside scope. Do not present model confidence as statistical confidence.

## Security and user access

The current app is a local, single-user prototype without authentication,
organization ownership checks, or multi-tenant isolation. Keep it bound to
loopback. Before any shared or public deployment:

- Add authenticated identities, organization membership/role checks, and
  server-enforced ownership on uploads, batches, facts, analytics, and RAG
  documents.
- Apply tenant scoping in service methods and database constraints; do not
  rely on client-supplied organization IDs as authorization.
- Separate RAG document access from analytics fact access and define retention,
  deletion, backup, and export policies.
- Encrypt transport and storage as appropriate, protect credentials, redact
  logs, and prevent sensitive cell contents from entering telemetry or LLM
  prompts by default.
- Add file content validation, upload limits, CSRF protections for browser
  sessions, rate limits, audit trails, concurrency and timeout controls,
  dependency scanning, and incident procedures.
- Do not ingest real patient data in this portfolio phase. A future clinic
  dataset requires a privacy/legal assessment and an explicitly approved
  minimum-data design.

## Testing and performance strategy

Begin with a small, labeled synthetic fixture and a schema contract. Tests
should cover:

- Header/schema versions, encodings, malformed rows, oversized files,
  spreadsheet archive limits, formula cells, empty files, and invalid dates.
- Duplicate and repeated imports, idempotency, row-level errors, user
  confirmation, cancellation, rollback, and atomic promotion.
- Organization isolation and role authorization for every API operation.
- Metric formulas against manually calculable fixtures, reconciling monthly
  sums with interval totals and validating funnels/cohorts.
- API response schemas, pagination, sorting/filtering, empty/error states, and
  frontend-to-API behavior. Use fakes for fast tests.
- A separately opt-in integration test that imports the synthetic sample,
  queries documented metrics, and checks explanations against structured
  evidence. Keep real model weights out of the default test path.

Measure parse/validation time, rows per second, peak memory, database commit
time, aggregation latency, API p50/p95, and browser rendering for the target
20,000-row file. Record hardware, versions, dataset dimensions, and cold/warm
conditions. Start with indexed SQL aggregation; add pre-aggregation only if
measurements show it is needed. Avoid materializing all rows into frontend
state; use summary endpoints and pagination for detail tables.

## Suggested delivery stages

1. **Inspect contract:** user places the synthetic PDF and CSV in a local,
   ignored test-data directory. Record headers, data quality, date span, and
   PDF contents; do not commit either file.
2. **Agree definitions:** approve column mapping, profile, deduplication,
   currency/timezone, and KPI definitions before writing migrations.
3. **Implement staged import:** schema versioning, bounded validation,
   preview, confirmation, transactional batch persistence, and cleanup.
4. **Implement deterministic metrics:** typed APIs and regression fixtures;
   verify sums against independently calculated expected values.
5. **Connect UI:** replace one dashboard profile at a time with API-backed
   metrics, preserving an explicit synthetic-demo mode and reliable empty/error
   states.
6. **Add explanations and access controls:** only after data lineage and
   authorization are established; complete security, performance, and privacy
   review before any broader exposure.

No analytics backend, database migration, or CSV/Excel processing is included
in this plan file.

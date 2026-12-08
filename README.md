# AI Document RAG Assistant

A local portfolio project with a Next.js business intelligence dashboard and a
FastAPI document assistant. Import CSV or Excel files to explore business
metrics, or upload PDFs and ask questions with page-level citations. The
document assistant uses Sentence Transformers, FAISS, and Qwen.

![Executive dashboard showing an imported fictional marketing dataset](./frontend/screenshots/business-dashboard-northstar.png)

The screenshot shows the Marketing Agency overview after importing the
[Northstar sample CSV](./examples/northstar-marketing-leads.csv), which contains
582 fictional leads from January through December 2025.

## Quick start

Install Python 3.9 or later and Node.js 20.9 or later. Clone the repository
if you need a local copy.

```bash
git clone https://github.com/tahirislamkt-123/ai-document-rag-assistant.git
cd ai-document-rag-assistant
```

From the repository root, set up and start the API in one terminal.

```bash
python3 -m venv .venv
source .venv/bin/activate
python -m pip install -r requirements.txt
python -m uvicorn backend.api.app:app --host 127.0.0.1 --port 8000 --workers 1
```

From the repository root, start the web app in a second terminal.

```bash
cd frontend
npm ci
npm run dev
```

Open the [dashboard](http://127.0.0.1:3000) in your browser.

### Load the sample dashboard

1. Open **Data**, select the **Marketing Agency** dataset profile, and choose
   `examples/northstar-marketing-leads.csv` in the file picker.
2. Click **Preview dataset**. Check that the date field maps to `lead_date`,
   revenue to `revenue_gbp`, and marketing cost to `marketing_cost_gbp`.
3. Keep the default validation policies and click **Confirm import**. The
   app activates the imported dataset and selects **All Time**.
4. Open **Executive overview** to see the 582 imported records, revenue and
   spend trends, and performance by source. You can return to **Data** to
   activate another import.

### Ask questions about PDFs

1. Open the [Document Assistant](http://127.0.0.1:3000/assistant) and upload a
   text-based PDF.
2. To enable generated answers, set `RAG_CALIBRATION_FILE` when starting the
   API. The first model load may download weights.
   [Calibration instructions](#calibration-and-answerability)
3. Select the PDF and ask a question about its contents. When the assistant
   returns a cited answer, open a citation to inspect the referenced PDF page.

### Publish changes to GitHub

From the repository root, review the pending files and the repository
configured as `origin`. If you publish to a fork, change `origin` to your
fork's URL first with `git remote set-url origin YOUR_GITHUB_REPOSITORY_URL`.

```bash
git status --short
git remote -v
git add -A
git diff --cached --stat
git diff --cached --name-only
git commit -m "Add business dashboard and reproducible demo"
git push -u origin HEAD
```

Review the staged list before committing. Keep private uploads, local data,
and credentials out of the commit. GitHub renders the screenshot from its
relative path in this README.

## Verified capabilities

- Extracts text per PDF page, splits it into deterministic word chunks, and
  retains document, page, and chunk provenance.
- Embeds and indexes each document separately; retrieval is restricted to the
  document IDs selected for that question.
- Uses a labeled retrieval calibration set to fail closed when no calibrated
  answerability gate is configured or evidence is below the calibrated cutoff.
- Generates answers with Qwen2.5-0.5B-Instruct, enforces a prompt token budget,
  and validates generated citation labels against retrieved sources.
- Persists document metadata, extracted chunks, per-document FAISS indexes,
  and private source PDFs locally.
- Provides FastAPI upload/list/health/ask/PDF-view routes and a Next.js
  App Router UI with same-origin server-side API proxies.
- Keeps conversation history in browser memory only; prior turns are not sent
  to the model as context.

## Architecture and RAG data flow

```mermaid
flowchart TD
    Browser[Next.js document UI] -->|same-origin requests| Proxy[Next.js API routes]
    Proxy -->|loopback only| API[FastAPI service]
    PDF[PDF upload] --> Validate[Size, signature, page and text limits]
    Validate --> Extract[pypdf page text extraction]
    Extract --> Chunk[Word chunks with page and chunk IDs]
    Chunk --> Embed[Sentence Transformer embeddings]
    Embed --> Index[Per-document FAISS index]
    Index --> Store[(Private local document store)]
    Store --> API
    Question[Question and selected document IDs] --> API
    API --> QueryEmbed[Embed question]
    QueryEmbed --> ScopedSearch[Search only selected FAISS indexes]
    ScopedSearch --> Gate[Calibrated answerability gate]
    Gate -->|sufficient| Prompt[Budgeted prompt with untrusted evidence]
    Prompt --> Qwen[Qwen autoregressive generation]
    Qwen --> ValidateCitations[Validate citation labels and map provenance]
    ValidateCitations --> Proxy
    Gate -->|insufficient or uncalibrated| Abstain[Abstain without generation]
    Abstain --> Proxy
    Proxy --> Browser
```

In short: embeddings help retrieval find relevant passages; the generator
produces language from those passages. Retrieval and generation can fail
independently, and source links preserve provenance but do not by themselves
prove that every generated claim is entailed by its source.

## Setup and startup

Use Python 3.9 or newer:

```bash
python -m venv .venv
source .venv/bin/activate
python -m pip install -r requirements.txt
python -m pip install -r requirements-dev.txt
```

Start one local worker, bound to loopback:

```bash
uvicorn backend.api.app:app --host 127.0.0.1 --port 8000 --workers 1
```

FastAPI's lifespan startup loads the shared `all-MiniLM-L6-v2` embedding model
and persisted document indexes once. Qwen's generator object is initialized
with the service but loads its tokenizer and weights lazily on the first
answerable question. Model downloads, if needed, go to the Hugging Face cache,
not this repository. For offline use, set `HF_HUB_OFFLINE=1` and
`TRANSFORMERS_OFFLINE=1` before startup; missing embedding weights make the
service unhealthy, and missing Qwen weights produce HTTP 503 on inference.

The standard fake-based suite and the real-model smoke tests are:

```bash
python -m unittest discover -s tests -v

python -m evaluation.evaluate_retrieval

RUN_QWEN_INTEGRATION=1 \
HF_HUB_OFFLINE=1 \
TRANSFORMERS_OFFLINE=1 \
OMP_NUM_THREADS=1 \
MKL_NUM_THREADS=1 \
OPENBLAS_NUM_THREADS=1 \
python -m unittest tests.test_api_real_model tests.test_qwen_integration -v
```

The opt-in test needs both model weights already cached and never downloads
them. Thread limits are needed for the local macOS FAISS/PyTorch wheels, which
may load conflicting OpenMP runtimes.

## API

Interactive API documentation is at `http://127.0.0.1:8000/docs`.

### `GET /health`

Reports `ready` when the embedding service and indexes initialized. The Qwen
state is initially `lazy`; if Qwen fails at inference, health becomes
`unavailable` and the endpoint returns HTTP 503.

### `POST /documents/upload`

Upload one multipart field named `file`. The file needs a `.pdf` extension,
PDF magic bytes, and must be readable and unencrypted. Successful ingestion
returns HTTP 201:

```bash
curl -F 'file=@./handbook.pdf' http://127.0.0.1:8000/documents/upload
```

Example response:

```json
{
  "document_id": "3fc728ea6e644b9bb4a8f7570509f1fb",
  "filename": "handbook.pdf",
  "uploaded_at": "2026-11-18T00:00:00+00:00",
  "page_count": 12,
  "chunk_count": 35,
  "source_available": true
}
```

PDF ingestion is synchronous: the request stays in a processing state until
extraction, chunking, embedding, and indexing finish. There is no background
queue or percentage progress endpoint.

### `GET /documents`

Lists indexed document metadata. The generated document ID is stable across
service restarts and should be sent back by the client when asking questions.
Only successfully indexed documents appear in this list. `source_available`
indicates whether the original PDF can be opened; documents indexed before
Milestone 5 may not have a retained original.

### `GET /documents/{document_id}/file`

Streams the original PDF for a known document ID with a private, no-store
response. The route validates the opaque ID and resolves only files under that
document's storage directory. The web app opens a page using a PDF fragment
such as `#page=4`. This route is not an authorization mechanism; keep both
servers bound to loopback.

### `POST /ask`

The request must name one or more document IDs. Retrieval is restricted to
those documents; there is no implicit search over other uploads.

```bash
curl http://127.0.0.1:8000/ask \
  -H 'Content-Type: application/json' \
  -d '{
    "question": "How much annual leave do full-time employees receive?",
    "document_ids": ["3fc728ea6e644b9bb4a8f7570509f1fb"],
    "top_k": 3
  }'
```

The response includes `answer`, `status`, `citations`, `abstention_reason`, and
the retrieval assessment when available:

```json
{
  "answer": "Full-time employees receive 25 days of annual leave. [1]",
  "status": "answered",
  "citations": [
    {
      "citation": 1,
      "document_id": "3fc728ea6e644b9bb4a8f7570509f1fb",
      "page": 4,
      "chunk_id": "3fc728ea6e644b9bb4a8f7570509f1fb:p4:c1"
    }
  ],
  "abstention_reason": null,
  "retrieval_assessment": {
    "sufficient": true,
    "empirical_precision": 1.0,
    "calibration_id": "handbook-calibration",
    "reason": null
  }
}
```

Status values are `answered`, `abstained`, and `calibration_required`.
Without a calibration file the service fails closed: it returns
`calibration_required` and does not call Qwen. If calibration rejects the
retrieved evidence, the response is `abstained`.

### Validation and error behavior

| Condition | HTTP response |
|---|---|
| Upload body/file exceeds the configured limit | 413 `upload_too_large` |
| Non-PDF filename | 415 `pdf_extension_required` |
| Malformed, encrypted, or unreadable PDF | 422 `invalid_pdf` |
| Valid PDF with no extractable text | 422 `empty_document` |
| Missing selected document ID | 404 `selected_document_not_found` |
| Invalid question or document selection | 422 validation error |
| Embedding model unavailable at startup | 503; `/health` is unavailable |
| Qwen unavailable during generation | 503 `generation_model_unavailable` |
| Persistent document data is corrupt | 500 `document_store_error` |

Encrypted PDFs, scanned-image PDFs (no OCR), zero-text documents, and malformed
files are not indexed. Each upload is limited to 10 MiB by default, 200 pages,
and 1,000,000 extracted text characters. A question is limited to 2,000
characters, a request to 20 selected document IDs, and retrieval to 10 chunks.
Limits can be adjusted with `RAG_MAX_UPLOAD_BYTES`, `RAG_MAX_PAGES`,
`RAG_MAX_TEXT_CHARACTERS`, `RAG_MAX_QUESTION_CHARACTERS`,
`RAG_MAX_SELECTED_DOCUMENTS`, `RAG_TOP_K`, and `RAG_MAX_PROMPT_TOKENS`.

## Ingestion, indexing, and persistence

`pypdf` extracts text page by page. The deterministic word chunker carries the
page number and generated chunk ID into metadata; the text is embedded with
the shared `all-MiniLM-L6-v2` model and indexed as normalized vectors using
FAISS inner product. Source PDFs are retained for page citations and viewers,
in addition to extracted text and vectors.

By default, `.data/` stores:

- `documents.json`: document ID, sanitized filename, upload time, page and
  chunk counts. It is replaced atomically.
- `documents/<document-id>/chunks.json`: extracted chunk text and its
  immutable document/page/chunk provenance.
- `documents/<document-id>/source.pdf`: the original uploaded PDF, retained
  privately so a citation can open the corresponding page.
- `documents/<document-id>/vectors.faiss`: that document's FAISS index.

Each document has a separate index. For a question, the service embeds the
query once, searches only the selected per-document indexes, and merges their
ranked hits. On restart it loads the saved FAISS indexes rather than embedding
the stored chunks again. New document files are prepared in a staging
directory and renamed into place before the metadata manifest is atomically
updated. The local data directory is permission-restricted and ignored by Git.
It contains private original PDFs, extracted document text, and vectors;
protect and back it up accordingly. Do not commit it.

## Milestone 5: Next.js document assistant

![Desktop assistant with selected PDF and source citation](./frontend/screenshots/document-assistant-desktop.png)

![Mobile assistant layout](./frontend/screenshots/document-assistant-mobile.png)

Screenshots use synthetic preview data; no private PDFs or document contents
are included.

The interface uses the Next.js App Router, React, TypeScript, and responsive
CSS. Start FastAPI as above, then in a second terminal:

```bash
cp frontend/.env.example frontend/.env.local
cd frontend
npm ci
npm run dev
```

Open `http://127.0.0.1:3000`. The `RAG_API_BASE_URL` setting is server-only and
must point to a loopback HTTP address; the API proxy rejects non-loopback
targets. The frontend server also binds to `127.0.0.1`. Do not add a
`NEXT_PUBLIC_` prefix to backend configuration or expose either service to a
network without authentication, ownership checks, request limits, and resource
protections.

The Next.js route handlers proxy health, document listing, upload, questions,
and PDF viewing to FastAPI. Upload and question request bodies are bounded by
the proxy before forwarding and are validated again by FastAPI. The sidebar
lists indexed documents and sends only checked document IDs to `/ask`. Upload
shows a processing state while the synchronous backend extracts, chunks,
embeds, and persists the PDF; it does not claim percentage progress.

RAG concepts in the interface:

- **Embeddings and retrieval:** the backend maps question and chunk text into
  vectors, then selects the most relevant chunks only from checked documents.
  Selection is a retrieval scope, not a model instruction to search the whole
  library.
- **Grounding and generation:** Qwen generates autoregressively, predicting
  answer tokens from the question and retrieved evidence supplied in its
  prompt. The model does not receive frontend conversation history.
- **Source provenance:** citation number, document ID, page, and chunk ID come
  from the backend. The UI resolves the document ID to the listed filename and
  links to that document's retained PDF page; it does not make up citations.
- **Errors and hallucinations:** bad retrieval and bad generation are distinct
  failure modes. Calibration can make the backend abstain when evidence is
  insufficient, but similarity scores are not probabilities and citations do
  not prove factual entailment. Verify consequential claims in the source.

Conversation messages live only in browser memory and disappear on reload.
Follow-up questions are independent `/ask` requests; no persistent chat history
or multi-turn model context is implemented. PDFs are retained in `.data/`;
`source_available: false` is shown for older indexed documents whose original
file was previously discarded.

Frontend checks:

```bash
cd frontend
npm test
npm run lint
npm run typecheck
npm run build
```

## Calibration and answerability

No universal similarity cutoff is safe across documents. To enable answering,
set `RAG_CALIBRATION_FILE` to a JSON list of labeled top-hit score examples
measured with the same embedding model and representative document collection:

```json
[
  {"score": 0.81, "answerable": true},
  {"score": 0.42, "answerable": false},
  {"score": 0.72, "answerable": true},
  {"score": 0.55, "answerable": false}
]
```

Both labels are required. The current service uses `minimum_precision=1.0` and
chooses the highest-recall cutoff that produced no false positives in the
provided calibration examples. The calibration ID is the configuration
filename without its extension. This empirical result is not a probability
and does not guarantee future precision. If no cutoff meets the objective,
the gate rejects all queries. Recalibrate when the embedding model or document
collection changes; do not use the tiny sample evaluation set as a production
calibration set.

## Runtime and security

- **FastAPI lifespan** owns long-lived resources: it creates the embedding
  model, loads persisted indexes and metadata, and creates one Qwen generator.
  Model initialization errors are logged and surfaced through `/health`.
- **Dependency injection** is used at the service boundary: factories can
  provide fake embedding/generation components in tests. API handlers retrieve
  the one lifespan-created service from application state rather than
  reloading models per request.
- **Latency and concurrency:** embedding model initialization can delay
  startup; Qwen loads on the first generation, which is slower than subsequent
  requests. A process-local semaphore allows only one upload/indexing or
  question-generation operation at a time. This is intentionally a single
  worker prototype; multiple workers would duplicate models and do not share
  the in-memory document registry or lock.
- **API validation:** multipart uploads are bounded before form parsing and
  during temporary-file writes. The service limits file count, field count,
  PDF pages/text, question length, selected IDs, and `top_k`. Generated IDs
  are opaque identifiers, not authorization.
- **Local-only prototype:** there is no authentication, user ownership,
  tenant isolation, rate limiting, or durable multi-process coordination.
  Bind to `127.0.0.1`; do not expose this service to a network or use it for
  sensitive multi-user data. Before any public deployment, add authentication,
  per-user document authorization, request/rate limits, process and storage
  isolation, monitoring, and appropriate resource/time limits.
- Retrieved PDF text is untrusted data and is not executed. The prompt asks
  Qwen to ignore embedded instructions, but prompt wording does not eliminate
  prompt-injection or hallucination risk.

## Milestone 6: Evaluation and measured results

### Retrieval

Run the labeled retrieval evaluation with:

```bash
python -m evaluation.evaluate_retrieval
```

The corpus contains **4 synthetic passages** and **4 labeled answerable
queries**. Hit@K is the fraction of queries with at least one relevant passage
in the top K. MRR@3 is the mean reciprocal rank of the first relevant passage
within the top three (zero when no relevant passage is found).

| Metric | Result | Sample |
|---|---:|---:|
| Hit@1 | 1.000 (4/4) | 4 queries |
| Hit@3 | 1.000 (4/4) | 4 queries |
| MRR@3 | 1.000 | 4 queries |

These are results on a tiny synthetic corpus, not evidence of general retrieval
quality. Four short, distinct policy passages make this task unusually simple.

### Answer, abstention, and citation checks

The opt-in real-model RAG test uses **8 labeled calibration examples** (4
answerable, 4 unanswerable) and **2 evaluation cases** (1 answerable, 1
unanswerable), with the cached `all-MiniLM-L6-v2` and
`Qwen/Qwen2.5-0.5B-Instruct` models. The calibration data is small, synthetic,
and semantically related to the evaluation corpus; it is not an independent
benchmark.

| Check | Result | What was actually checked |
|---|---:|---|
| Expected answerable chunk retrieved in top 3 | 1/1 | Expected chunk ID was present in the real retrieval results |
| Answer reference check | 1/1 | Generated answer contained the labeled answer reference (`25`) |
| Citation provenance | 1/1 | Every citation label in the response mapped to a returned source whose document/page/chunk matched an actual retrieved hit; the expected source was cited |
| Labeled support span in cited chunk | 1/1 | The expected text span (`25 days`) was in the actual retrieved chunk for the expected citation |
| Unanswerable calibrated abstention | 1/1 | The held-out office-location query was rejected by the calibrated gate |

On this sample, the answerable retrieval error count was **0/1** and the
generation-or-citation regression count after successful retrieval was **0/1**.
Those are diagnostic outcomes on one answerable example, not reliable rates.
The answer-reference check is a narrow automated regression check, not a
semantic factuality metric. The model also generated extra claims from other
retrieved passages; their individual entailment was not independently scored.
The support-span check establishes that a labeled span occurs in the cited
retrieved chunk; it does not prove that every sentence in an answer is
faithfully entailed. A larger, independently authored and human-adjudicated
evaluation set is needed for meaningful answer-quality claims.

### Local performance sample

One cached-model run was measured on **Apple M4, arm64, macOS 26.6.2**,
Python **3.9.6**, with Sentence Transformers **5.1.2**, PyTorch **2.8.0**,
FAISS CPU **1.13.0**, Transformers **4.57.6**, and FastAPI **0.128.8**.
The embedding model was `sentence-transformers/all-MiniLM-L6-v2` on MPS;
Qwen `Qwen/Qwen2.5-0.5B-Instruct` ran on CPU. The frontend used Node
**24.14.1**, Next.js **16.4.6**, and React **19.3.1**.

| Operation | Observed time | Conditions |
|---|---:|---|
| Embedding model load | 0.439 s | Cached local model |
| Calibration FAISS index build | 0.292 s | 4 synthetic passages |
| FastAPI startup | 0.005 s | Embedding model already loaded and injected |
| Synthetic PDF upload and indexing | 0.034 s | One-page, one-chunk PDF; models already loaded |
| First API answer | 6.675 s | Includes retrieval, lazy Qwen setup and generation |
| Warm repeated API answer | 1.481 s | Same question and document, same process |
| Calibrated abstention | 0.035 s | No Qwen generation |

These are single observations, not p50/p95 benchmarks. They depend on warm
filesystem/model caches, a tiny PDF, device placement, and background system
load; they do not predict larger-document latency. Qwen's lazy model load is
included in first-answer latency and is not timed separately. The clearest
measured bottleneck is autoregressive Qwen inference: a warm answer still took
about 1.48 s in this small smoke test, while a calibrated abstention avoided
generation. Measure representative document sizes and repeated trials before
considering quantization, acceleration, batching, or a different serving
architecture.

## Milestone 6: Security review and deployment readiness

### Controls verified in this local prototype

- Uploads have a configured byte limit, PDF signature/extension checks,
  malformed/encrypted PDF handling, page and extracted-text limits, and
  controlled private temporary storage.
- Document IDs and source paths are validated; source resolution is confined
  to the document store. The Next.js proxy accepts only loopback backend URLs,
  bounds request bodies, and validates PDF IDs.
- Selected document IDs scope retrieval to their per-document indexes.
- React displays model output as text rather than interpreting it as HTML.
- Retrieved PDF text is treated as untrusted prompt data, and the prompt size
  is bounded. This is prompt-level mitigation, not a deterministic defense
  against prompt injection.
- The documented Next.js and FastAPI configurations bind to `127.0.0.1`.

### Finding and unresolved risks

| Severity | Finding | Status |
|---|---|---|
| High | Document listing and PDF retrieval have no authentication or ownership checks. Any caller who can reach the local service can list documents or fetch a PDF by ID. | Accepted only for a loopback-only, single-user prototype; not fixed by opaque IDs or retrieval scoping. |

Cross-user access cannot be meaningfully tested because there are no user
identities or ownership records. The API also has no rate limiting or explicit
HTTP/model-operation timeout. Inference concurrency is limited by an
in-process semaphore, which is not shared across workers. Prompt injection and
model hallucinations remain possible, and citations are provenance mappings,
not proof of claim entailment. **Do not expose either service to a network or
use it for multi-user/private workloads.** A public deployment requires
authentication, per-user authorization and storage isolation, request/rate
limits, explicit operation timeouts, monitoring, and security testing.

Both `npm audit` and `npm audit --omit=dev` reported **zero known dependency
vulnerabilities** in the current frontend lockfile.

## Engineering notes and portfolio summary

### Key AI concepts

- **Embeddings:** the sentence-transformer maps text to vectors so semantically
  related questions and passages can be compared even when wording differs.
- **Cosine similarity:** vectors are normalized and FAISS uses inner product;
  for normalized vectors, inner product equals cosine similarity. Similarity
  ranks candidates; it is not a probability that an answer is true.
- **Chunking:** splitting page text into bounded overlapping word spans gives
  retrieval focused evidence while retaining page/chunk provenance. Chunks
  that are too small lose context; chunks that are too large dilute retrieval
  and consume prompt budget.
- **FAISS and retrieval:** FAISS searches dense vectors for top-ranked chunks.
  The selected document IDs restrict which indexes are searched; ranking
  quality is measured separately from answer generation.
- **RAG and Qwen inference:** retrieval places candidate evidence in the
  prompt; Qwen then generates tokens autoregressively, one token at a time.
  The language model can still misread or overstate the retrieved text.
- **Token budgets:** the prompt budget bounds evidence size to fit the model's
  context and limits; evidence is shortened deterministically when needed.
- **Grounding and provenance:** the backend carries immutable document/page/
  chunk identifiers outside generated text, then maps valid model citation
  labels back to those sources. A citation proves where a source came from,
  not that the source logically supports every claim.
- **Calibration:** answerability is a decision cutoff selected from labeled
  retrieval examples. Its measured precision on a tiny calibration set is not
  a probability or a guarantee on new documents.

### Case study

**Problem:** make a small PDF collection searchable and answerable without
sending documents to a hosted model service.

**Approach:** built a local PDF ingestion pipeline, page-aware chunking,
normalized sentence embeddings, per-document FAISS indexes, calibrated
retrieval gating, and Qwen answer generation. Wrapped it in a FastAPI service
and a responsive Next.js UI with selected-document retrieval and provenance-
backed PDF citations.

**Measured result:** Hit@1/Hit@3/MRR@3 were each **1.000 on 4 synthetic
retrieval queries**. The cached real-model smoke test passed its one
answer-reference, citation-source/support-span, and unanswerable-abstention
checks. These small sample results are reported with their limits, not as
general accuracy claims.

**CV-ready statement:** *Built a local-first PDF RAG assistant with page-aware
chunking, Sentence Transformers, per-document FAISS retrieval, calibrated
abstention, Qwen2.5 grounded generation, and FastAPI/Next.js interfaces;
evaluated retrieval and citation behavior on labeled synthetic cases and
documented security, latency, and benchmark limitations.*

## Test results and limitations

Latest offline backend suite: **35 tests, 33 passed, 2 opt-in real-model tests
skipped**. The separate cached real-model suite passed **2/2 tests**. Retrieval
metric regression tests passed **4/4**. `pip check` reported no broken Python
requirements. Frontend verification: **6 tests passed**; lint, TypeScript
checks, and the optimized production build passed, with all frontend routes
generated. The local production proxy smoke test completed PDF upload, listing,
viewing, and a selected-document ask that returned `calibration_required`
without a configured calibration file.

The real-model tests never download weights and are not run by the default
suite. Limitations also include no OCR, no document deletion endpoint, retained
original PDFs using local storage, a small synthetic calibration corpus,
no persistent conversation memory, and single-process concurrency. The
application is suitable for a local portfolio demo, **not production or
public deployment**.
# ai-document-rag-assistant

## Business intelligence dashboard prototype

The business intelligence workspace opens with deterministic synthetic demo
data. The Executive Overview can also show aggregates from an active CSV or
Excel import. The Document Assistant is available at `/assistant`.

### Dashboard routes

| Route | Purpose |
|---|---|
| `/overview` | Executive KPIs, revenue/spend trends, conversion funnel, channels/campaigns, segments, and demo activity |
| `/analytics` | Monthly trend charts and selectable 6-month, 12-month, 3-year, or 20-year views |
| `/leads` | Industry-specific conversion funnel and searchable source breakdown |
| `/revenue` | Synthetic revenue, marketing investment, operating cost, ROI, and procedure revenue views |
| `/insights` | Clearly labeled `Demo Insights — Not AI-Generated`, evidence placeholders, and forecast/scenario previews |
| `/data` | PDF document assistant plus CSV/XLSX preview, column mapping, import, activation, replacement, deletion, and dataset selection |
| `/reports` | Report layout preferences; downloading remains disabled until real reports are generated |
| `/settings` | Industry profile, browser-local theme, and future integration preferences |
| `/assistant` | Existing PDF upload, document selection, RAG questions, and citations |

The root `/` redirects to `/overview`. Navigation, industry selection, and
date range controls are shared across dashboard routes. The Marketing Agency
and Hair Transplant Clinic profiles use the same components with different
labels, metrics, conversion stages, and synthetic records. Profile, period,
and theme preferences are stored in browser local storage. Light and dark
themes are available.

Without an active imported dataset, the 20-year view creates **240
deterministic monthly points for 2006–2025** in the frontend. It does not
represent an imported historical dataset. Monthly clinic values reconcile
through enquiries → consultations booked → consultations completed →
surgeries booked → surgeries performed. Marketing source and campaign
allocations sum back to period lead, conversion, revenue, and spend totals.
Customer lifetime value and attribution are explicitly illustrative
assumptions, not measured business results. Period comparisons compare each
selected window against the immediately preceding window. When a dataset is
active, `/overview` uses deterministic aggregates returned by FastAPI instead
of these demo values; the other dashboard routes remain synthetic.

Charts are accessible SVG components implemented with the existing React and
CSS stack; no chart dependency was added. Source tables support search and
column sorting. The mobile navigation can be opened by button and dismissed
with Escape. Reports can export calculated aggregate CSVs for an imported dataset. Other
report configuration and download features remain planned.

![Marketing Agency executive dashboard — synthetic demo data](./frontend/screenshots/business-dashboard-marketing.png)

![Hair Transplant Clinic dashboard — fictional operational metrics](./frontend/screenshots/business-dashboard-clinic.png)

![Mobile responsive dashboard](./frontend/screenshots/business-dashboard-mobile.png)

All images above show synthetic preview data. The clinic profile contains
fictional operational counts only and provides no clinical, diagnostic, or
treatment recommendations.

### Local startup

Start the existing local FastAPI service from the repository root in one
terminal:

```bash
source .venv/bin/activate
uvicorn backend.api.app:app --host 127.0.0.1 --port 8000 --workers 1
```

In another terminal:

```bash
cd frontend
npm ci
npm run dev
```

Open `http://127.0.0.1:3000`. To use the PDF assistant, keep the backend
available on loopback and configure its existing model and calibration
settings as documented above.

### Business dataset workflow

The local-only `/data` workflow accepts `.csv` and `.xlsx` files. It stages an
upload for preview, shows detected columns/types and up to 12 sample rows,
then imports only after the user selects an industry profile, mapped fields,
and explicit invalid-row and duplicate-row policies. Dates are required.
Imports retain row-level aggregate-ready values in SQLite; files are not turned
into RAG chunks. Exact same-file re-imports for the same profile are rejected.
For a mixed-industry file, choose **Split file into both profiles** and map
Industry; the two profile datasets are written in one transaction. The exact
file replacement option allows a failed import to be retried without leaving
stale records or dashboards.
Invalid rows default to rejection; duplicate rows require an explicit
keep/skip/reject choice. Skipped invalid/duplicate rows are counted and
reported, with up to 100 invalid-row reasons returned.

The database is `.data/analytics.sqlite3` (separate from PDF manifests and
FAISS indexes), with WAL journaling and restrictive local file permissions.
The upload preview stage is temporary and is cleaned when the API starts.
Back up the SQLite database consistently, including its WAL state; do not copy
or commit `.data/`. The current default limits are 50 MiB, 250,000 data rows,
100 columns, and 10,000 characters per cell. They can be adjusted with
`RAG_DATASET_MAX_UPLOAD_BYTES` and `RAG_DATASET_MAX_ROWS`. CSV must be UTF-8
(optional BOM); XLSX is read-only and requires `openpyxl`.

The implemented backend API is:

| Method and route | Behavior |
|---|---|
| `POST /datasets/preview` | Multipart `file`; returns preview ID, column/type suggestions, sample, and file digest |
| `POST /datasets` | JSON import confirmation (`preview_id`, `filename`, `profile`, `mappings`, `duplicate_policy`, `invalid_policy`); `profile` accepts `marketing`, `clinic`, or `both`, with optional `replace_existing` |
| `PUT /datasets/{id}` | Atomically replaces a dataset using the same import-confirmation body |
| `GET /datasets?profile=marketing` | Lists datasets; profile is optional (`marketing` or `clinic`) |
| `POST /datasets/{id}/activate` | Selects the active dataset for its profile |
| `DELETE /datasets/{id}` | Deletes its metadata and rows |
| `GET /datasets/{id}/analytics` | Deterministic totals and `month`, `year`, or mapped-category grouping; accepts date bounds and JSON-encoded category filters |
| `POST /datasets/{id}/calculate` | Evaluates a bounded arithmetic expression over approved aggregate names |
| `GET /datasets/{id}/export.csv` | Downloads grouped aggregate rows with spreadsheet-formula protection |
| `POST /datasets/{id}/explain` | Sends aggregate evidence, not source records, to the existing Qwen generator |

Currently available mappings include date, revenue, spend, contribution,
delivery cost, status, source, campaign, region, service, industry, conversion
flags, consultation/surgery counts, cancellations, and lead/customer
identifiers. The dashboard provides an **All Time** date range for historical
imports. Currency symbols are taken from a consistent recognized monetary
column suffix (`_gbp`, `_usd`, or `_eur`); otherwise monetary values are shown
without an assumed currency symbol. This dataset's mapped fields identify
GBP. Analytics provides record counts, revenue/spend
totals, converted counts/rates, cost per lead, ROAS, revenue less spend, and
grouped trends where mapped fields support them. Unsupported values remain
unavailable; revenue less spend is not net profit. Conversion and ROI labels
are based on simplified status semantics and should not be treated as audited
business metrics. Calculated expressions support only safe arithmetic on
approved aggregate names; they do not execute Python, SQL, or function calls.

### Dataset verification and current limits

The backend tests include a generated 20,000-row fixture and compare imported
record, revenue, spend, conversion totals, and yearly groups against
independently accumulated fixture values. The supplied synthetic
`rag_business_leads_2006_2025_20000.csv` was also imported locally using
`lead_date` (not numeric `month`) as the required event date. It contains
20,000 rows across 24 columns, with 10,000 rows per industry and dates from
2006-01-02 through 2025-12-28. The failed zero-row Marketing Agency dataset
was replaced transactionally by the two active profile datasets. Import
result: **20,000 successful rows, 0 invalid, 0 duplicates**; the 10,000 rows
from the other industry are reported as excluded in each profile dataset.
Both profile totals, all 20 annual groups, and the dashboard's All Time values
were reconciled against independently accumulated source CSV values.

| Profile | Rows | Revenue | Marketing cost | Source contribution | Converted | Conversion rate | Cost/lead | Revenue/spend |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| Marketing Agency | 10,000 | £12,968,486.37 | £558,696.01 | £5,789,858.08 | 1,248 | 12.48% | £55.87 | 23.21× |
| Hair Transplant Clinic | 10,000 | £6,663,928.26 | £555,524.97 | £2,955,796.73 | 1,265 | 12.65% | £55.55 | 12.00× |

These are synthetic values from the provided CSV. Surgery counts and
revenue-per-surgery are unavailable because the source schema has no surgery
booked/completed fields. The file remains in local staging/data storage only
and is not part of the repository. The uploaded PDF was not available for
testing in this importer-debugging run.

Dataset IDs scope analytics operations but are not authorization. There is no
authentication, tenant isolation, ownership check, or user-level access
control. Run only on loopback with synthetic/non-sensitive data; do not expose
this prototype publicly or import real patient-identifying data. Imports run
synchronously in a worker thread (not a durable background job), so progress
reporting, cancellation, and multi-worker import coordination are not
implemented. The frontend connects active datasets to the Executive Overview;
the remaining analytics pages use synthetic demo data. AI explanations are
optional, use only deterministic aggregate output, and do not establish
causation.

### Frontend verification

```bash
cd frontend
npm test
npm run lint
npm run typecheck
npm run build
```

The frontend tests cover 20-year dataset length, period and source-total
reconciliation, clinic funnel ordering, industry switching, date-range changes,
search/sort, browser-local appearance/profile preferences, insights labeling,
keyboard dismissal of the mobile navigation, dataset upload/preview/import,
row-level import errors, imported GBP chart rendering, All Time filtering,
industry switching, and real aggregate rendering. Existing Document Assistant component and proxy
tests remain part of the same suite. Run Python regression tests with
`source .venv/bin/activate && python -m unittest discover -s tests -v`.

Observed verification on the current macOS development environment:

| Check | Result |
|---|---|
| Backend regression suite | 49 passed; 2 opt-in real-model cases skipped in the default run |
| Frontend Vitest suite | 18 passed across 4 files |
| ESLint and TypeScript | Passed with no lint warnings |
| Next.js production build | Passed; routes include dataset API proxies and `/assistant` |
| 20,000-row generated fixture | Preview 0.037 s, SQLite import 0.318 s, yearly analytics 0.076 s; totals independently reconciled |
| Supplied 20,000-row CSV | 20,000 imported; 0 invalid; 0 duplicates; 10,000 rows per active profile; independent source/API totals reconciled |
| Live dashboard | Loopback FastAPI health returned ready; Next.js overview loaded imported data, and All Time rendered 10,000 Marketing Agency rows and GBP KPIs/charts |
| Opt-in real Qwen RAG evaluation | Passed: answerable result 1/1 with expected text and citation support; unanswerable abstention 1/1 |
| Real Qwen FastAPI smoke test | Passed generated-PDF upload, grounded answer/citation, warm answer, and calibrated abstention |
| Live dataset proxy smoke test | Preview → import → activate → analytics → CSV export → delete passed using a generated 2-row fixture |
| Live Qwen aggregate explanation | HTTP 200 and citation-backed response from aggregate-only evidence on the generated fixture |

The generated-dataset timing above was measured on the local macOS arm64
development environment with a temporary SQLite database. The real-model
FastAPI smoke test measured 4.388 s for the first answer, 1.178 s for a warm
answer, and 0.035 s for calibrated abstention (Qwen inference on CPU). These
are small local smoke-test measurements, not service-level performance
guarantees.

The generated-fixture live smoke tests were cleaned up after execution. They
are not imports or measurements from the user's 20,000-row file. Real-model
tests are opt-in and use only already-cached weights:

```bash
RUN_QWEN_INTEGRATION=1 HF_HUB_OFFLINE=1 TRANSFORMERS_OFFLINE=1 \
OMP_NUM_THREADS=1 MKL_NUM_THREADS=1 OPENBLAS_NUM_THREADS=1 \
.venv/bin/python -m unittest tests.test_qwen_integration tests.test_api_real_model -v
```

### Current boundaries and next phase

Dashboard insights remain demo-only unless explicitly returned by the
aggregate explanation endpoint; forecasts and scenario bars are placeholders.
Metric definitions, business-specific funnels, retention/LTV, arbitrary
historical comparisons, and most analytics-page data connections remain
incomplete. The existing RAG and dataset services are local-only prototypes
with no authentication or document ownership; do not expose them publicly.
Next, validate the supplied synthetic files and their intended field mappings,
then add formal schema/migration management, job progress, more complete
deterministic business metrics, and dataset-backed views beyond `/overview`.

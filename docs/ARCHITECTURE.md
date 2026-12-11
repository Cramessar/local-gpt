# Architecture and trust boundaries

## Live deployment

```mermaid
flowchart TD
  UI["Next.js workspace"] --> Proxy["Same-origin API proxy"]
  Proxy --> API["FastAPI evidence service"]
  API --> Store["SQLite documents and runs"]
  API --> Runtime["Configured model runtime"]
  Runtime --> API
  API -->|"Answer events and source passages"| UI
```

The browser cannot submit a provider URL. The Next proxy forwards a fixed API path allowlist to `TOOLS_URL`, injects the optional server API key, streams responses, rejects cross-origin writes, and aborts upstream work on disconnect. FastAPI owns extraction, retrieval, provider adapters, and saved runs. Only the UI port binds to the host in the default Compose setup.

`POST /v1/chat` retrieves before inference and sends events in order: `evidence`, `stage`, `delta`, optional `error`, `done`. `done.run` includes the source snapshot, provider/model, answer, completion status, retrieval time, and available usage. Stream errors are visible and partial answers remain incomplete. Stop disconnects the provider request. Runtime cancellation behavior also depends on the model server. No chain-of-thought or provider reasoning fields are sent to the UI.

## Storage and retrieval

- SQLite with foreign keys and WAL stores workspace, document, chunk, and run records. Original uploads are **not** retained in v2; extracted text and metadata are. Back up the database consistently, using SQLite backup or by stopping the service before copying its files.
- Documents are hashed from normalized extraction sections. Identical extracted content within a workspace reuses the document; the same content in another workspace is independent.
- Chunk target: 1,300 characters with 160-character overlap. PDF passages retain the actual page. DOCX/text use passage ordinals; no invented page numbers. Paragraph structure is retained where extraction supplies it.
- Default retrieval computes BM25-style lexical scores over current passages in the selected workspace. It is a small-collection implementation in Python, not a database full-text index. It does not stem words. Two distinct non-stopword query terms are required when available; this heuristic can still miss relevant sources or retrieve irrelevant ones.
- Optional Ollama embeddings use `/api/embed` with `truncate: false`. Vectors are model-tagged. Cosine results above a 0.45 heuristic threshold combine with lexical rankings through reciprocal rank fusion (constant 60). Similarity is **not confidence**. Semantic coverage depends on which documents have been indexed with the configured model; reindex after changes.
- Retrieval accepts at most 12 passages, defaults to 6, and bounds model context to 18,000 source characters. Search is limited to 20,000 candidate passages. Select fewer documents for larger collections; a scalable index and performance benchmarks are future work.
- Archiving excludes a source from new searches. Deletion cascades to its passages. Saved investigations deliberately retain their evidence snapshots; deleting a source is not deletion of all previous copies. There is no per-run deletion UI yet. Backups and exported reports also retain copies.

The static demo uses the same UI with a separate browser adapter and the shared synthetic corpus. Its lexical algorithm uses the same scoring approach and expected-source fixtures. It is not a semantic-model emulator. It reads no production backend configuration.

## API surface

| Endpoint | Purpose |
| --- | --- |
| `GET /health` | API process readiness, not model readiness |
| `GET /v1/runtime` | Provider discovery and observed host metrics |
| `GET /v1/workspaces` / `POST /v1/workspaces` | List/create collections |
| `POST /v1/sample` | Idempotently add the fictional demo corpus |
| `GET/POST /v1/workspaces/{id}/documents` | Inventory/upload |
| `GET/PATCH/DELETE /v1/workspaces/{id}/documents/{doc}` | Inspect/archive/delete |
| `POST /v1/workspaces/{id}/documents/{doc}/reindex` | Embed with the configured model |
| `POST /v1/search` | Retrieve source passages without generation |
| `POST /v1/chat` | Stream grounded or explicitly general answers |
| `GET /v1/workspaces/{id}/runs[/{run}]` | List/read saved investigation snapshots |
| `POST /v1/workspaces/{id}/evaluate` | Run up to 30 question/expected-document checks |

The schema is available at `/docs` on a locally run API. Example search body: `{"workspace_id":"operations","question":"accounts missing scope","k":6,"document_ids":[]}`. Evaluation body: `{"cases":[{"question":"accounts missing scope","expected":["accounts-contract"]}]}`. Chat adds `provider`, `model`, `mode` (`evidence` or `general`), `format` (`answer`, `triage`, `decision`), and optional bounded user/assistant history. The current UI treats each question as an independent saved investigation.

## Input and application boundaries

10 MB per upload; 12 MB request limit enforced before parsing, including chunked requests; 1.5 million extracted characters; PDF maximum 200 pages; DOCX expanded-size check; at most 2,000 passages per document. These limits reduce accidental resource exhaustion; this is not a hardened hostile-document ingestion service. PDF decompression/parser work is not isolated in a resource-limited worker. Add sandboxed extraction, deadlines, quotas and queueing before accepting untrusted external uploads at scale.

CORS uses explicit origins. API keys stay server-side. React Markdown does not render raw HTML and external Markdown images are disabled. Fonts ship locally. Documents, prompts and generated text are never intentionally written to request logs. Model runtimes can have their own logging and egress behavior.

Workspace IDs scope data access but are not authorization. Browser local storage and SQLite are not encrypted by the application. The default deployment is single-user and loopback-only; a shared service needs authenticated identity, authorization per workspace, audit retention and egress controls. There is no tool execution or broad filesystem API.

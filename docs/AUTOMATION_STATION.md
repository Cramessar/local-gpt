# Automation Station: product and engineering decisions

The user-facing problem is scattered automation: one tool watches files, another produces a daily document, and each has a different setup and model connection. Automation Station provides one setup flow and one review/history surface. A workspace contains agent definitions and their outputs. Each definition binds one input folder, an optional output folder, a profile and a schedule.

The first version deliberately offers bounded, useful recipes. A task description controls the briefing prompt; archive and accounting recipes use fixed rules described in the UI. Describing a new capability does not grant an agent arbitrary computer access.

## Execution boundaries

```mermaid
flowchart TD
  UI[Agent setup] --> API[Validated API]
  API --> DB[(SQLite queue)]
  Clock[Local scheduler] --> DB
  DB --> Worker[Single worker]
  Worker --> Graph[LangGraph stages]
  Graph --> Files[Mounted folders]
  Graph --> Models[Selected provider]
  Graph --> Review[Saved report and review]
  Review --> Output[Approved output]
```

The graph is inspect → work → report. Job persistence and scheduling are separate from the graph. Single-worker locking uses `flock`; Docker/Linux is the supported background execution environment. Graceful shutdown keeps that lock until an active job finishes, including file-copy threads. Forced termination is recovered as an interrupted run. API workspaces remain compatible with the prior evidence/chat application at `/research`.

Archive bytes use immutable hash names, write/fsync/atomic installation and read-back verification. A manifest associates original names with versions; disappearance changes presence metadata, not stored content. Marker files prevent an offline mount from looking like a valid empty root. These checks are intended for trusted local mounts, not a hardened filesystem sandbox against a hostile process racing symlinks or modifying archived objects. Narrow the mounted roots and protect output permissions.

Structured order data is validated independently from model outputs. AI candidates remain excluded until a person confirms them. Review is atomic and scoped to the run's candidate IDs; publication is gated on completed review. Duplicate conflicts remain excluded even after review. Word output uses actual tables and deterministic ZIP bytes so publication retries cannot produce a different artifact solely because of ZIP timestamps. Reports retain hashes of original inputs, but not full source PDFs; reviewers should retain the original files.

Cloud keys use Fernet encryption; the UI receives `has_key`, not secret values. Anthropic and OpenAI destinations are fixed. Ollama is an administrator-supplied server URL. Model errors omit upstream response bodies. No provider fallback. `store:false` is used for OpenAI; it does not mean the provider has no retention. LangSmith tracing is disabled for workflow invocation.

## Acceptance walkthrough

1. Create Studio and Personal Files workspaces; connect a read-only synced folder and writable output folder.
2. Archive a text file, change it, run again, remove the source, run again. Both prior contents remain verified, mapped to the original filename. Corrupt a retained object: the next run must fail rather than claim protection.
3. Add a CSV, a duplicate XLSX, and a text PDF or DOCX order. Run Daily Orders. Only structured rows enter subtotals; duplicate rows count once. A proposed document line remains pending.
4. Attempt publication: blocked until every candidate is confirmed or excluded. Correct a quantity, save review, verify exact recalculated currency totals, approve, open the generated Word document.
5. Switch another agent to Ollama while Daily Orders uses Claude. Read the run's captured profile and revision. Disallow cloud processing and verify cloud selection is rejected. No actual provider account is required for mock contract tests.
6. Enable a schedule, close the browser and verify server activity. Restart with a queued job: it continues. Restart during work: it is marked interrupted, with no automatic repeat model charge. Pause future schedule slots.
7. Run the static preview: sample labels remain visible, keys cannot be entered, schedule times do not pretend to be live, and edits persist only in that browser.

## Next iterations with measurable acceptance

- Folder restore browser: select original name/version and recover to a separate chosen folder; prove content hash equality and never overwrite by default.
- Richer document extraction: OCR, configurable column mappings, explicit invoice tax/shipping/discount reconciliation, per-field evidence and reviewer edit history.
- More reliable operations: run cancellation, worker heartbeat, bounded retries with idempotency keys, configurable time/token budgets, retention and telemetry that remain local.
- Multi-user deployment: authentication, workspace ACLs, audit identity, separate secrets service and connector credential scopes before exposing this as a shared company service.
- Connector expansion: Microsoft Graph OAuth/change cursors with reconciliation and webhook renewal. Graph reports deletions after they happen; retain copies while content is available. Do not promise before-delete interception.
- Evaluation: representative anonymized order fixtures and a per-model field-accuracy suite. Lower price or local execution alone does not establish adequate extraction quality.

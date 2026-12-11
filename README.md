# Automation Station

**A local-first home for useful agents.** Give a helper a task, a workspace, a model and a schedule. Review what it did before publishing its reports.

Formerly LocalGPT. The existing evidence/chat workspace remains at `/research`; the home screen now organizes agents, folders, model profiles and run history.

## Three jobs you can run today

| Agent | Reads | Produces | Uses AI? |
|---|---|---|---|
| Folder Keeper | A locally synced folder | Verified, content-addressed versions and a filename/version manifest on a mounted NAS | No |
| Daily Orders | CSV, XLSX, JSON, text PDF, DOCX, TXT, Markdown | Reviewed line items, currency subtotals and a Word report | For document extraction; structured rows and arithmetic use code |
| Folder Briefing | A bounded folder of readable documents | A report following your instructions, with requested source references | Your chosen profile |

Choose **Claude, OpenAI or Ollama per agent**. Provider keys are encrypted on the server. Cloud processing must be explicitly allowed for that agent. No automatic provider fallback. The interactive web preview uses clearly labelled fictional files and reports; it never collects API keys, accesses folders or runs background schedules.

## Start locally

```bash
git clone --branch codex/automation-station https://github.com/Cramessar/local-gpt.git
cd local-gpt
docker compose up --build -d
```

Open **http://localhost:5173**. The API is internal to Docker. Docker Desktop with WSL2 is the recommended Windows runtime; native Windows Python is not supported by the background worker lock. One API worker runs per database. The browser may close; the server and mounted drives must remain running.

1. Create a workspace.
2. Copy `compose.folders.example.yml` to `compose.folders.yml`; replace the host input/NAS paths with existing directories. Input mounts are read-only. Keep source and destination trees separate.
3. Put a `.station-root` text file containing `station-input` in the input root, and one containing `station-nas` in the NAS root. These markers prevent an absent/replaced mount from masquerading as an empty folder. Do not create them in an unmounted NAS fallback directory.
4. Start with `docker compose -f docker-compose.yml -f compose.folders.yml up -d`. Ensure the container user (UID 10001) can read input and write output. The output filesystem must support atomic rename and hard links; test the connection before scheduling.
5. In **Connections & models**, add folder connections and, if needed, a provider profile with an exact model ID. Ollama uses `OLLAMA_URL` from `.env` (default: `http://host.docker.internal:11434`). Cloud profiles use their official API endpoints.
6. Create an agent, test a small folder, review its output, then enable a schedule.

For OneDrive, mark inputs **Always keep on this device**. Online-only placeholders may not be readable inside Docker. This integration reads an already synced folder; it does not implement Microsoft OAuth or intercept remote deletes.

## Daily order inputs

Structured files use these exact columns/keys, one line item per row:

```csv
order_id,line_id,date,customer,item,quantity,unit_price,currency
CS-1042,1,2026-12-11,Nora Bennett,NFC guest key,12,32.50,USD
```

XLSX reads all sheets with this header. Formulas are rejected; export calculated values first. JSON accepts an array of line objects or `{ "orders": [...] }`. Dates are `YYYY-MM-DD` in the agent's timezone; daily schedules cover the current local date. Run another date manually from a report's **Another day?** control.

PDF/DOCX/text orders use the selected model to propose line items. Every candidate requires human confirmation or exclusion. Missing values are never guessed into totals. Source quotes and fingerprints accompany results. Scanned/image-only files require OCR outside the app. Invalid files/rows and conflicting duplicate IDs are listed as exclusions; they never silently disappear from the report. A partial report can be approved with its exceptions visible.

Totals use decimal arithmetic and per-line half-up rounding. Identical `(order_id, line_id)` copies are deduplicated; conflicting copies are all excluded. Orders with mixed currencies are excluded. Supported currencies: USD, CAD, GBP, EUR, AUD, NZD. Subtotals exclude tax, shipping, discounts and refunds. This is an operational summary, not a general accounting system.

## File protection, precisely

Folder Keeper copies content while it is available, verifies SHA-256, and retains every observed version when the source disappears. It never deletes source files or propagates deletions. A content-addressed `objects/` directory stores bytes; `manifest.json` maps original relative filenames to hashes; immutable per-run snapshots retain that mapping. To restore a version, copy the named hash object back to its original filename. A restore UI is planned.

**This is not complete backup coverage.** Files deleted before the first successful copy cannot be recovered; changes between scans, offline periods and partial syncs can be missed. Missing/unreadable roots fail the run; mount markers guard identity. Test retention and restore behavior with sample files before depending on it. Incomplete jobs can leave additional verified objects; the next run safely reuses them.

## Model profiles and privacy

- Claude: Messages API, bearer API key, version `2026-10-21`; an organization-scoped key may need an Anthropic workspace ID.
- OpenAI: Responses API with `store: false`. Provider retention policies still apply.
- Ollama: local `/api/chat`, explicitly selected model. Capability and extraction quality depend on that model.
- API keys never enter run snapshots or API responses. They are Fernet-encrypted in SQLite with a generated `/data/station.key`, or an explicitly supplied `STATION_MASTER_KEY`. Back up the key separately from the database. Encryption at rest does not protect a compromised host with both files.
- LangGraph executes the three bounded workflow stages. LangSmith tracing is disabled around runs. Models cannot execute shell commands, send messages, change permissions or delete sources.
- One trusted local operator, not multi-tenant SaaS. Workspaces organize data; they are not per-user authorization boundaries. Keep the web port bound to localhost unless you add authentication and a reviewed access layer.

## Scheduling and recovery

SQLite persists agent definitions, immutable run configuration snapshots, queued jobs, reports and approvals. A single server worker scans schedules and processes one job at a time. A partial unique index prevents overlapping jobs for an agent. Missed slots coalesce into one run; this is not exactly-once execution. Daily times use IANA timezones: spring gaps advance to the first valid minute, repeated fall times run once on the first occurrence.

Queued jobs survive restarts. In-flight jobs are marked interrupted and require an explicit rerun, avoiding silent repeated model charges. LangGraph manages stage execution; the SQLite queue and scheduler are application code. There is no distributed worker fleet or persisted LangGraph checkpoint replay in this release. Pausing prevents future schedule slots; already queued/running jobs finish.

Initial limits: 500 files, 10 MB per file, 100 MB per run, 1,000 order lines, 10 model-extracted order documents per run, 24,000 characters per extracted order document, 48,000 characters per briefing. Requests time out after 90 seconds per model call. No silent truncation or inferred prices.

## Development and validation

```bash
python -m venv .venv
.venv/bin/pip install -r backend/requirements-dev.txt
.venv/bin/python -m pytest backend/tests -q
cd web
npm ci
npm test
npm run typecheck
npm run build
npm run build:demo
```

The demo exports to `web/out`; live mode uses the same-origin Next.js API proxy. Automated tests exercise archive retention/corruption, folder boundaries and mount identity, mixed order formats, review gates, duplicate/conflicting totals, DST schedules, restart recovery, credentials, provider request contracts and existing research behavior. Provider tests use mock HTTP responses; they do not establish live account/model quality. CI also builds and starts the actual containers and exercises the deployed proxy/worker.

See [architecture and acceptance](docs/AUTOMATION_STATION.md), [iteration plan](docs/ROADMAP.md), and [prior research workspace architecture](docs/ARCHITECTURE.md).

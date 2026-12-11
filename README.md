# LocalGPT · Evidence workspace

**Find the answer. Keep the evidence.**

A private research and troubleshooting workspace for people who need to explain a finding, not just receive a fluent answer. Organize runbooks and documents, investigate a question with a local model, inspect the exact passages behind its citations, and export a reviewable record.

Built by [Chris Ramessar](https://cramessar.github.io). The December 2026 redesign focuses on evidence, failure transparency, and product quality. The conversation update adds a calmer chat interface and persistent follow-ups. [Conversation design and next steps](docs/CONVERSATION_DESIGN.md). [Read the review](docs/DECEMBER_2026_REVIEW.md) · [Architecture and limits](docs/ARCHITECTURE.md) · [Five-minute demo](docs/DEMO.md) · [Migration from v1](docs/MIGRATION.md).

## What it does

- **Conversations:** continue a research thread, search recent conversations, edit or retry a message as a new branch, and reopen the complete thread. A persistent composer keeps attachments, source selection, model and response preferences in reach.
- **Evidence:** stream answers from Ollama or an OpenAI-compatible runtime; inspect each answer’s source passages in an optional drawer; choose a research answer, troubleshooting brief, or decision memo; stop generation; export Markdown with evidence.
- **Knowledge:** separate document collections into workspaces; extract PDF, DOCX, text, Markdown, CSV, JSON and logs; deduplicate content; archive stale guidance; delete indexed passages; add optional embeddings.
- **Quality lab:** test whether questions retrieve expected documents, including a negative case that should return no evidence. Run your own checks and export the results. These are retrieval checks, **not model accuracy scores**.
- **Runtime:** discover installed models, see provider readiness and actual reported usage. No fabricated GPU performance, automatic provider switches, or hidden cloud inference.
- **Interactive demo:** the same UI can be exported as a static site. Retrieval and text uploads work in the browser; guided responses are explicitly labeled samples. Other questions show extracts. No model is run in this mode.

## Start locally

Prerequisites: Docker with Compose, and an installed Ollama model if you want generated answers. The UI, document library and retrieval checks work without a GPU or model. No weights are automatically downloaded.

```bash
git clone https://github.com/Cramessar/local-gpt.git
cd local-gpt
docker compose up --build
```

Open **http://localhost:5173**. Choose **Load sample investigation**, then inspect **Runtime**. By default the API connects to Ollama on the host at `http://host.docker.internal:11434`. If your host runtime only listens on loopback, configure it for Docker host access or use the optional container below. Keep its port restricted to your machine and Docker network.

The application UI binds to `127.0.0.1`; the API is internal to Compose. `LOCALGPT_API_KEY` is an optional shared API key between the web server and API, **not user authentication**. This release is intended for one trusted user on a local machine. Do not expose it to a shared network without an authentication and access-control design.

### Optional Ollama container

Copy `.env.example` to `.env` and set `OLLAMA_URL=http://ollama:11434`.

```bash
docker compose --profile ollama up --build -d
# Substitute an appropriate model you have chosen for your hardware.
docker compose exec ollama ollama pull <model-name>
```

For NVIDIA acceleration with the Container Toolkit installed:

```bash
docker compose -f docker-compose.yml -f compose.gpu.yml --profile ollama up --build -d
```

Select the discovered model in the chat composer. The default optional image is Ollama `0.40.21`, the stable release observed in the December 11 review; override `OLLAMA_IMAGE` deliberately when updating. See [Ollama Docker guidance](https://docs.ollama.com/docker).

### Compatible runtimes and embeddings

Set `OPENAI_BASE_URL` to a local OpenAI-compatible base URL, including `/v1` when required, and `OPENAI_API_KEY` if required. Restart the API and refresh Runtime. vLLM and LM Studio are examples; their protocol adapters are tested with fixtures, not certified against every runtime or model. A model endpoint outside your machine receives the context you send to it. Privacy depends on the server configuration.

Set `EMBED_MODEL` to an already installed Ollama embedding model for hybrid retrieval. New uploads are embedded in batches. Use the Reindex action on existing documents. Changing this setting does not rewrite old vectors automatically. Embedding failure produces a visible warning and uses lexical retrieval; generation failure never silently changes providers. No embedding model is bundled.

## Development and checks

Python 3.12+ and Node 24 are used for validation. In one terminal:

```bash
python -m venv .venv
# Activate the environment using your platform's normal command.
pip install -r backend/requirements-dev.txt
# Native development: point to the host runtime, not Docker's host alias.
# Bash: export OLLAMA_URL=http://127.0.0.1:11434
# PowerShell: $env:OLLAMA_URL='http://127.0.0.1:11434'
python -m uvicorn app:app --app-dir backend --host 127.0.0.1 --port 8000
```

In another terminal:

```bash
cd web
npm ci
npm run dev
```

Run validation from the repository root:

```bash
python -m pytest backend/tests -q
cd web
npm run typecheck
npm test
npm run build
npm run build:demo
```

The static demo is written to `web/out`. Serve that directory with a static host. The regular production build must run again before `npm start` after building the demo. Never pass provider keys with a `NEXT_PUBLIC_` prefix. The demo has no API route or model connection; documents and runs are stored in this browser's local storage.

GitHub Actions runs Python tests on 3.12 and 3.14, frontend tests and both builds on Node 24, plus a Docker boot and same-origin API smoke test. The tests use deterministic provider fixtures: **successful protocol tests are not evidence of real-model quality or latency**. Use the [local model acceptance checklist](docs/DEMO.md#live-model-acceptance) before presenting live inference.

## Boundaries

No OCR, image understanding, web browsing, MCP execution, autonomous remediation, multi-user login, or encryption-at-rest is provided. Source text is untrusted data; prompt instructions reduce accidental obedience but do not eliminate prompt injection. The model has no execution tools. Citation validation only checks that IDs resolve to retrieved passages; people still need to verify claims.

This is a deliberate first release of the evidence workflow. [The roadmap](docs/ROADMAP.md) defines measurable next iterations rather than advertising unfinished capabilities.

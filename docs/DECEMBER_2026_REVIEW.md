# LocalGPT product and engineering review — December 11, 2026

Reviewed baseline: `48d4bbed710fa150cf185941d89039a7a7ff1827` (November 2, 2025). This is a source review, not a claim that the original deployment was running or compromised.

## Product direction

A private evidence workspace for research and technical troubleshooting. A user should be able to bring documents, ask a question, inspect the passages behind an answer, identify missing evidence, and keep a useful investigation record. Local inference remains central. The portfolio demo must clearly distinguish sample responses from an actual running model.

## Baseline findings

| Area | Observed source behavior | Upgrade acceptance |
| --- | --- | --- |
| Chat | Both providers request `stream: false`; the page turns many API failures into `(no reply)` | Stream visible answer text, support cancellation, preserve readable upstream errors |
| Retrieval | Query failures and zero hits can silently continue as ordinary chat | Document-grounded questions disclose unavailable retrieval or missing evidence |
| Provenance | Context contains filename/chunk labels but chat responses omit the retrieval evidence | Answers retain inspectable source passages and stable document references |
| Documents | Uploads lack size bounds; UUID chunks accumulate; listing is a raw directory listing | Workspace-scoped inventory, bounded extraction, content deduplication and consistent deletion |
| Runtime | Compose starts Ollama and GPU-only vLLM together; UI readiness checks vLLM even when Ollama is selected | CPU-compatible base setup, optional inference profiles, provider-specific readiness |
| Dependencies | Next 14.2.4 / React 18.2; unbounded Python package versions; development frontend image | Supported stable versions, committed locks, production builds and CI |
| Tool handling | Custom JSON-tool prompt; no verified tool execution loop | Describe actual capabilities; avoid presenting prompt-only tool instructions as integrated tools |
| Application boundaries | Wildcard credentialed CORS and broadly exposed compose ports; unused file helper uses a string-prefix containment check | Same-origin application API, loopback defaults, bounded operations and explicit local-only scope |
| Validation | No automated test suite or CI in the reviewed snapshot | Retrieval, isolation, parsing, provider errors/streams and UI build checks |

## Current documented baseline

These are observed product capabilities, not an official universal “December 2026 standard.”

- [Ollama chat API](https://docs.ollama.com/api/chat): streaming, tools, format controls and usage timing.
- [Ollama structured output](https://docs.ollama.com/capabilities/structured-outputs): JSON-schema constrained output. Schema validity alone does not establish factual support.
- [Ollama embeddings](https://docs.ollama.com/api/embed): explicit embedding endpoint and truncation control.
- [Open WebUI document workflow](https://docs.openwebui.com/features/knowledge/): scoped document context and inspectable citations. This establishes the expectation that a document answer should expose its evidence.
- [LM Studio MCP](https://lmstudio.ai/docs/developer/core/mcp): standardized tool integrations with tool restrictions. General MCP execution needs a separately designed trust/permission model; it is not a prerequisite for a complete evidence workflow.
- [Next.js support policy](https://nextjs.org/support-policy): 16.x Active LTS; 15.x Maintenance LTS; 14.x is outside the listed supported versions.
- [FastAPI release notes](https://fastapi.tiangolo.com/release-notes/): current release 0.166.0 dated December 9, 2026.

The npm registry reported Next 16.5.1, React 19.3.1 and TypeScript 7.0.2 during this review. Use committed resolved dependency versions and report the versions actually installed and tested.

## Priorities

1. A reliable end-to-end evidence investigation: documents, scoped retrieval, cited answers, trace details and export.
2. Reproducible onboarding and an interactive portfolio demo that works without a GPU.
3. A retrieval evaluation workbench with labeled expectations and explicit separation from generation quality.
4. Follow-on work: model comparison against the same evidence, reranking and richer document extraction, then bounded tool integrations. These require measured acceptance rather than a feature checklist.

## Implemented release candidate

The v2 branch implements the evidence workflow, document lifecycle, explicit provider adapters, retrieval checks, static demo adapter, production images, and CI. SQLite replaces the prototype's duplicate Chroma code paths; the migration document preserves old data and requires re-import rather than claiming an automatic conversion. Local embeddings are optional and incomplete semantic coverage is disclosed.

Validation performed during development: Python API/store/extraction/provider tests; Node retrieval, export, stream-parser and proxy tests; TypeScript checking; normal production and static-demo builds. The browser walkthrough exercised citation inspection, no-evidence answers, custom checks, workspace separation and archival causing a previously passing check to fail. The npm advisory audit returned zero reported vulnerabilities for the installed dependency tree on December 11, 2026; this is not a security certification.

Actual model output quality, GPU performance, large-corpus scalability and hostile-document parser isolation remain unverified. Docker boot is covered by the GitHub CI job; its actual result must be checked before claiming a container smoke test passed. See the live acceptance steps and roadmap for the next release gates.

# Measured iterations

| Iteration | User problem | Proposed change | Acceptance evidence |
| --- | --- | --- | --- |
| v2 foundation | Answers lack a reviewable source trail | Scoped sources, streaming, snapshots, archive/delete, retrieval checks | Synthetic smoke tests, error-path tests, browser walkthrough, container boot |
| Retrieval benchmark | Keyword overlap can miss paraphrases or retrieve weak matches | Held-out public documentation corpus; compare lexical, hybrid and reranking | At least 30 labeled questions with separate unanswerable cases; recall@6, false-positive rate, latency and index cost |
| Model evaluation | A valid citation can still support the wrong claim | Same-context model comparisons and claim-level human review | Versioned prompts/models; factual support rubric; unsupported-claim and abstention rates; real timing |
| Document fidelity | Scans and tables lose context | Sandboxed OCR and structure-aware parsing | PDF page/table fixtures; resource limits; exact provenance after reindex |
| Investigation lifecycle | Source changes and retention need control | Document versions, saved-run deletion, export/import, retention controls | Citation stability across versions; complete deletion semantics; restore tests |
| Shared workspace | Local scoping is not team authorization | Identity, per-workspace access, audit trail and quotas | Cross-user negative tests, audit review, backup/restore and threat model |
| Bounded integrations | Investigation needs fresh evidence | Read-only connectors, then restricted MCP tools with explicit approval and audit | Permission boundaries, injection tests, timeouts and recorded actions; no unrestricted execution |

Do not add autonomous remediation before the evidence and authorization boundaries can support it. Each stage should produce a small, reviewable release and a benchmark comparison.

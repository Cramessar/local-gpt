# Automation Station iteration plan

## Delivered in this branch

A new agent hub at `/`, with existing research/chat at `/research`; three recipe types; mounted folder and NAS connections; per-agent Claude/OpenAI/Ollama profiles; persistent server scheduling and run history; reviewed mixed-format orders and Word exports; verified archive versions; an honest interactive sample preview.

## Next: trust the daily job

- Configurable schema mapping and OCR; complete invoices including tax, discounts, shipping and returns.
- Field-level evidence, immutable reviewer changes and representative model evaluation fixtures.
- Archive restore UI, coverage/gap indicators and larger streaming-file support.
- Cancellation, worker heartbeat, explicit inference budgets and retry controls.

## Then: share it with a team

Authentication and authorization before any company-wide/public deployment. Add scoped connector credentials, audit identity, workspace ACLs and multi-worker leases. Direct Microsoft Graph integration comes with initial snapshots, delta reconciliation and subscription renewal; it cannot recover bytes already deleted without another retained copy.

## Product guardrails

Keep setup understandable. Choose one model explicitly per agent; never silently route confidential input elsewhere. Use code for arithmetic and file operations. Make exclusions and uncertainty visible. Measure successful useful work, not the number of agents created.

# Five-minute interview walkthrough

Lead with the problem: “During an incident, I need to know where an answer came from and what is still unproven.” This connects software design to practical operational judgment.

1. **Chat:** open Operations handbook, choose “Investigate an API failure,” then send the question. The scenario is fictional: account reads return 403 after key rotation. The hosted preview explicitly labels its sample response.
2. **Inspect:** click S1 and S2. Show the exact contract and runbook passages. Explain why `MISSING_SCOPE`, entitlement failures and invalid credentials need different checks. A matching past incident does not establish the new incident's cause.
3. **Continue:** ask “What should we check for that?” The new turn keeps the thread. Open Sources for each answer to inspect its own evidence. Retry or edit a message to create a branch; reopen the original from Conversations.
4. **Challenge:** ask for the current production database password. The sample corpus supplies no adequate matching evidence. The app reports that gap instead of quietly switching to a general answer.
5. **Control knowledge:** open Knowledge and inspect the archived retry guidance. It is retained for context but excluded from new retrieval. Upload a small non-sensitive text note and ask a question using distinctive terms from it. The demo shows extracts; a live runtime synthesizes an answer.
6. **Measure and share:** run the Quality lab checks, add an expected-source case, and export results. Explain that retrieval coverage and generation accuracy are different measurements. Reopen the investigation and export Markdown with its source snapshot.

Optional: switch to Product decisions and show that saved runs and document scope change with it. Runtime explains exactly what is running, including the absence of an AI model in the preview.

## Engineering discussion

- API design: bounded, typed inputs; streaming event contract; cancellation; same-origin server proxy; no client-side provider secrets.
- Data integrity: content deduplication, foreign-key deletion, explicit archival and saved evidence snapshots.
- Model behavior: no silent provider fallback, no-evidence abstention, citation-ID validation separate from factual verification, untrusted source boundaries.
- Product iteration: start with a measurable workflow, expose its limits, then compare retrieval strategies against held-out questions rather than demo-only examples.
- Tradeoffs: a small local SQLite-backed index keeps installation simple. It is not a claim of large enterprise search scale or multi-tenant security.

## Live-model acceptance

The automated suite mocks provider protocols. Before demonstrating actual generation on a machine:

- Select an installed model in Runtime; record provider, exact model tag, quantization, context size and hardware.
- Load the sample corpus and run the Accounts API question. Inspect every cited claim against its passage; check that suggested validation was not described as already performed.
- Ask the no-evidence question. Confirm it returns without invoking the model.
- Ask a referential follow-up and inspect the expanded retrieval query. Verify the model uses fresh evidence and does not treat its earlier answer as proof. Retry and edit a middle turn; check that the original thread remains intact.
- Stop a longer answer; confirm the runtime receives cancellation and the partial run is incomplete.
- Stop the runtime, retry, and confirm the visible failure without a provider switch.
- If enabling embeddings, reindex all sample documents, run the same retrieval checks, and compare against lexical results. Record failures as well as successes.
- Add at least ten held-out questions from a public, versioned documentation set before claiming retrieval quality. Record expected sources independently, include ambiguous and unanswerable cases, and report recall plus false-positive rates. Five synthetic cases alone are a smoke test.

Do not quote model speed, token throughput, factual accuracy, or GPU utilization from sample playback. The preview's search time measures browser retrieval only.

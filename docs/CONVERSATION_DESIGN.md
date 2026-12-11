# LocalGPT conversation design

## Product direction

Make the main task feel like an ongoing conversation: ask, inspect, refine, and turn the result into something useful. Keep LocalGPT’s distinction visible: private runtime configuration, inspectable evidence, and honest uncertainty.

The design draws on familiar product patterns rather than copying branded screens. OpenAI describes Projects as related chats, files and instructions, including branching; Anthropic describes Artifacts as work displayed beside the conversation. Reviewed December 11, 2026:

- https://help.openai.com/en/articles/10169521-projects-in-chatgpt
- https://support.claude.com/en/articles/17153992-what-are-artifacts-and-how-do-i-use-them

## This iteration

- Quiet reading column, conversational user/assistant turns, restrained cyan and purple, locally served Atkinson Hyperlegible Next.
- Composer stays visible while messages scroll. Enter sends; Shift+Enter inserts a line; IME composition is respected. Stop remains available during streaming.
- Attach a document from the composer; select current sources, response style, grounding and model without leaving the conversation.
- Optional evidence drawer tied to a specific answer. Opening an earlier citation never substitutes the newest answer’s sources. Escape closes the drawer and returns focus; the mobile drawer contains keyboard focus.
- Saved root-to-leaf threads. Edit and retry create branches and retain the original. Search recent conversation titles and latest questions. Collapse desktop navigation; use a mobile menu on small screens.
- Up to six earlier turns sent to the model, with bounded characters and old citation markers removed. Referential retrieval uses up to three earlier questions, visible in the run details. See architecture for limits.

## Next priorities, not implemented

1. **An editable report beside chat.** Create a troubleshooting brief or decision memo; revise selected sections, keep evidence links stable, compare revisions, and export the current draft. This should be a stored artifact with versions, not a second view of a chat message.
2. **Workspace instructions and conversation organization.** Remember the purpose and desired output style of a workspace. Add rename/pin/delete, paginated full-history search, and explicit context controls. Instructions must never elevate uploaded document text into system authority.
3. **A stronger model setup flow.** Check actual model availability and capabilities, guide configuration, and run a small recorded acceptance case. Show measured behavior instead of promising that every compatible runtime behaves identically.
4. **Better follow-up retrieval.** Compare the current heuristic with a bounded query rewriter on held-out, multi-turn cases. Include subject changes, archived sources, ambiguous references and unanswerable questions. Measure retrieval misses and stale-context leakage separately.

## Verification scope

Automated tests cover parent scoping, immutable branches, legacy runs, six-turn bounds, citation-marker handling, interrupted parents, the 50-turn limit, archival, no-evidence follow-ups and the proxy route. Browser acceptance covers the visible chat flow and responsive layout. Provider tests remain deterministic fixtures; no real-model quality or latency claim follows from this UI release.

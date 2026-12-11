# Migrating from the 2025 prototype

This is a v2 application and API change. The old Chroma index and `/rag/*`, `/tool`, `/api/chat`, and `/api/ollama-models` endpoints are replaced by the documented `/v1/*` API behind `/api/service/*`.

1. Back up the existing Compose volume and repository checkout before switching branches. Preserve your original documents and any exported conversations. Do not run `docker compose down -v`.
2. Stop the old stack with `docker compose down`. Keep the same Compose project name/directory if you want to attach the existing `toolserver_data` volume. A different project name creates a different volume.
3. V2 retains `toolserver_data` but creates `/data/workspace.sqlite3`; it does not read, convert or delete `/data/chroma*` or `/data/files`. The old Ollama model volume is also retained. vLLM is now an external optional compatible provider; its old cache is not deleted.
4. The API runs as UID 10001. If the old volume's top-level directory is owned by root and the new service reports a permission error, give UID 10001 write access to the top-level data directory, for example `docker compose run --rm --no-deps --user root toolserver chown 10001:10001 /data`. This changes directory ownership; it does not recursively rewrite old contents.
5. Start the new stack, create workspaces, and re-upload the original documents. Old model identifiers and vectors are not assumed compatible. OCR is no longer automatic: convert scanned documents into text-based files before importing.
6. Review `.env.example`. Remove obsolete public backend URLs, GPU-metric and Chroma settings. Select your actual provider in Runtime. Configure `EMBED_MODEL` explicitly if semantic search is desired.
7. Run the sample retrieval checks and live-model acceptance steps before replacing a working deployment.

To roll back, stop v2 and check out the original commit `48d4bbed710fa150cf185941d89039a7a7ff1827`, using the preserved volume and configuration. The new SQLite file is independent; do not delete source data as part of rollback.

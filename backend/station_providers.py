"""Server-only model credentials and explicit per-agent routing; never auto-fallback."""

import json
import os
from pathlib import Path

import httpx
from cryptography.fernet import Fernet, InvalidToken


class ModelFailure(ValueError):
    pass


class Vault:
    def __init__(self, directory):
        key = os.getenv("STATION_MASTER_KEY", "").encode()
        if not key:
            path = Path(directory) / "station.key"
            if not path.exists():
                try:
                    fd = os.open(path, os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600)
                    with os.fdopen(fd, "wb") as handle:
                        handle.write(Fernet.generate_key())
                except FileExistsError:
                    pass
            key = path.read_bytes()
        self.fernet = Fernet(key)

    def seal(self, value):
        return self.fernet.encrypt(value.encode()).decode() if value else ""

    def open(self, value):
        try:
            return self.fernet.decrypt(value.encode()).decode() if value else ""
        except InvalidToken as exc:
            raise ModelFailure(
                "Model key cannot be decrypted. Restore the master key or save a new API key."
            ) from exc


class ModelGateway:
    def __init__(self, vault, transport=None):
        self.vault = vault
        self.transport = transport
        self.ollama = os.getenv(
            "OLLAMA_URL", "http://host.docker.internal:11434"
        ).rstrip("/")

    def target(self, profile):
        provider = profile["provider"]
        key = self.vault.open(profile.get("secret", ""))
        if provider != "ollama" and not key:
            raise ModelFailure(
                "Add an API key to this model profile in Connections & models."
            )
        if provider == "anthropic":
            headers = {
                "Authorization": "Bearer " + key,
                "anthropic-version": "2026-10-21",
            }
            if profile.get("workspace_header"):
                headers["anthropic-workspace-id"] = profile["workspace_header"]
            return "https://api.anthropic.com/v1", headers
        if provider == "openai":
            return "https://api.openai.com/v1", {"Authorization": "Bearer " + key}
        return self.ollama, {}

    async def call(self, profile, path, payload=None):
        base, headers = self.target(profile)
        try:
            async with httpx.AsyncClient(
                timeout=90, transport=self.transport, follow_redirects=False
            ) as client:
                response = await client.request(
                    "POST" if payload is not None else "GET",
                    base + path,
                    headers=headers,
                    json=payload,
                )
                if response.status_code >= 300:
                    raise ModelFailure(
                        f"{profile['name']} returned HTTP {response.status_code}. Check its key, model and provider limits."
                    )
                if len(response.content) > 2 * 1024 * 1024:
                    raise ModelFailure("Model response exceeds the output limit.")
                return response.json()
        except (httpx.HTTPError, json.JSONDecodeError) as exc:
            raise ModelFailure(
                f"{profile['name']} could not be reached or returned an unreadable response. No alternate provider was used."
            ) from exc

    async def test(self, profile):
        local = profile["provider"] == "ollama"
        data = await self.call(profile, "/api/tags" if local else "/models")
        names = [
            m.get("name") if local else m.get("id")
            for m in data.get("models" if local else "data", [])
        ]
        return {
            "ok": True,
            "models": names[:100],
            "selected_visible": profile["model"] in names,
            "note": "Connection and model catalog checked. Generation/tool quality is not tested; catalogs may be paginated.",
        }

    async def generate(self, profile, system, prompt):
        provider = profile["provider"]
        if provider == "openai":
            data = await self.call(
                profile,
                "/responses",
                {
                    "model": profile["model"],
                    "instructions": system,
                    "input": prompt,
                    "max_output_tokens": 6000,
                    "store": False,
                },
            )
            if data.get("status") != "completed":
                raise ModelFailure(
                    "OpenAI did not complete the response. No partial output was accepted."
                )
            text = "\n".join(
                c.get("text", "")
                for o in data.get("output", [])
                for c in o.get("content", [])
                if c.get("type") == "output_text"
            )
            usage = data.get("usage", {})
        elif provider == "anthropic":
            data = await self.call(
                profile,
                "/messages",
                {
                    "model": profile["model"],
                    "system": system,
                    "messages": [{"role": "user", "content": prompt}],
                    "max_tokens": 6000,
                },
            )
            if data.get("stop_reason") != "end_turn":
                raise ModelFailure(
                    "Claude did not finish a complete response. No partial output was accepted."
                )
            text = "\n".join(
                c.get("text", "")
                for c in data.get("content", [])
                if c.get("type") == "text"
            )
            usage = data.get("usage", {})
        else:
            data = await self.call(
                profile,
                "/api/chat",
                {
                    "model": profile["model"],
                    "messages": [
                        {"role": "system", "content": system},
                        {"role": "user", "content": prompt},
                    ],
                    "stream": False,
                    "options": {"temperature": 0.1, "num_predict": 6000},
                },
            )
            if not data.get("done") or data.get("done_reason") == "length":
                raise ModelFailure(
                    "The local model response was incomplete. Use a model with a larger output/context allowance."
                )
            text = data.get("message", {}).get("content", "")
            usage = {
                "input_tokens": data.get("prompt_eval_count"),
                "output_tokens": data.get("eval_count"),
            }
        if not text.strip():
            raise ModelFailure("The selected model returned no usable text.")
        return text, usage

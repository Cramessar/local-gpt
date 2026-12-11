"""Streaming local provider adapters. Server-configured destinations; no tool execution."""

from __future__ import annotations

import json
import math
import os

import httpx


class ProviderError(RuntimeError):
    pass


class Providers:
    def __init__(self, client_factory=httpx.AsyncClient):
        self.client_factory = client_factory
        self.ollama = os.getenv(
            "OLLAMA_URL", "http://host.docker.internal:11434"
        ).rstrip("/")
        self.compatible = os.getenv("OPENAI_BASE_URL", "").rstrip("/")
        self.key = os.getenv("OPENAI_API_KEY", "")
        self.embedding_model = os.getenv("EMBED_MODEL", "")

    def connection(self, provider):
        if provider == "ollama":
            return self.ollama, {}
        if provider == "openai" and self.compatible:
            return self.compatible, (
                {"Authorization": "Bearer " + self.key} if self.key else {}
            )
        raise ProviderError(
            "Configure OPENAI_BASE_URL on the local server before using a compatible provider."
        )

    async def runtime(self):
        result = []
        for provider in ("ollama", "openai"):
            if provider == "openai" and not self.compatible:
                result.append(
                    {
                        "id": provider,
                        "name": "OpenAI-compatible",
                        "status": "not_configured",
                        "models": [],
                    }
                )
                continue
            base, headers = self.connection(provider)
            item = {
                "id": provider,
                "name": "Ollama" if provider == "ollama" else "OpenAI-compatible",
                "models": [],
                "status": "unavailable",
            }
            try:
                async with self.client_factory(timeout=4) as client:
                    response = await client.get(
                        base + ("/api/tags" if provider == "ollama" else "/models"),
                        headers=headers,
                    )
                    response.raise_for_status()
                    data = response.json()
                    item["models"] = (
                        [
                            {
                                "id": m["name"],
                                "bytes": m.get("size"),
                                "family": m.get("details", {}).get("family"),
                                "quantization": m.get("details", {}).get(
                                    "quantization_level"
                                ),
                            }
                            for m in data.get("models", [])
                        ]
                        if provider == "ollama"
                        else [{"id": m["id"]} for m in data.get("data", [])]
                    )
                    item["status"] = "ready" if item["models"] else "no_models"
                    if provider == "ollama":
                        try:
                            running = await client.get(base + "/api/ps")
                            running.raise_for_status()
                            item["running"] = running.json().get("models", [])
                        except (httpx.HTTPError, ValueError):
                            item["running"] = []
            except (httpx.HTTPError, ValueError, KeyError, TypeError, AttributeError):
                item["message"] = (
                    "Could not reach this runtime. Check its URL, service and installed models."
                )
            result.append(item)
        return {
            "providers": result,
            "embedding_model": self.embedding_model or None,
            "retrieval": "hybrid" if self.embedding_model else "lexical",
            "scope": "Single-user local deployment. No automatic provider fallback.",
        }

    async def embed(self, texts):
        if not self.embedding_model:
            return None
        try:
            async with self.client_factory(
                timeout=httpx.Timeout(120, connect=5)
            ) as client:
                response = await client.post(
                    self.ollama + "/api/embed",
                    json={
                        "model": self.embedding_model,
                        "input": texts,
                        "truncate": False,
                    },
                )
                response.raise_for_status()
                vectors = response.json()["embeddings"]
                if (
                    len(vectors) != len(texts)
                    or not vectors
                    or not vectors[0]
                    or any(
                        len(v) != len(vectors[0])
                        or not all(
                            isinstance(x, (int, float)) and math.isfinite(x) for x in v
                        )
                        for v in vectors
                    )
                ):
                    raise ValueError("Invalid embedding dimensions")
                return vectors
        except (httpx.HTTPError, ValueError, KeyError, TypeError) as exc:
            raise ProviderError(
                "Embedding runtime unavailable or returned invalid vectors. Check EMBED_MODEL and reindex documents."
            ) from exc

    async def stream(self, provider, model, messages):
        base, headers = self.connection(provider)
        body = {"model": model, "messages": messages, "stream": True}
        if provider == "ollama":
            body["options"] = {"temperature": 0.2, "num_predict": 1600}
        else:
            body.update(
                {
                    "temperature": 0.2,
                    "max_tokens": 1600,
                    "stream_options": {"include_usage": True},
                }
            )
        try:
            async with self.client_factory(
                timeout=httpx.Timeout(180, connect=5)
            ) as client:
                async with client.stream(
                    "POST",
                    base
                    + ("/api/chat" if provider == "ollama" else "/chat/completions"),
                    json=body,
                    headers=headers,
                ) as response:
                    if not response.is_success:
                        raise ProviderError(
                            f"Model runtime returned HTTP {response.status_code}. Check the selected model and provider configuration."
                        )
                    done = False
                    async for line in response.aiter_lines():
                        if not line.strip() or line.startswith(":"):
                            continue
                        if provider == "openai":
                            if not line.startswith("data:"):
                                continue
                            line = line[5:].strip()
                            if line == "[DONE]":
                                done = True
                                break
                        try:
                            data = json.loads(line)
                        except json.JSONDecodeError as exc:
                            raise ProviderError(
                                "Model runtime sent a malformed stream."
                            ) from exc
                        if data.get("error"):
                            raise ProviderError(
                                "Model runtime reported a generation error. Check its logs and model availability."
                            )
                        if provider == "ollama":
                            content = data.get("message", {}).get("content", "")
                            if content:
                                yield {"type": "delta", "text": str(content)}
                            if data.get("done"):
                                done = True
                                yield {
                                    "type": "usage",
                                    "usage": {
                                        "input_tokens": data.get("prompt_eval_count"),
                                        "output_tokens": data.get("eval_count"),
                                        "model_duration_ms": round(
                                            data.get("total_duration", 0) / 1e6
                                        ),
                                    },
                                }
                                break
                        else:
                            choices = data.get("choices", [])
                            content = (
                                choices[0].get("delta", {}).get("content", "")
                                if choices
                                else ""
                            )
                            if content:
                                yield {"type": "delta", "text": str(content)}
                            if data.get("usage"):
                                yield {
                                    "type": "usage",
                                    "usage": {
                                        "input_tokens": data["usage"].get(
                                            "prompt_tokens"
                                        ),
                                        "output_tokens": data["usage"].get(
                                            "completion_tokens"
                                        ),
                                    },
                                }
                    if not done:
                        raise ProviderError(
                            "Model stream ended before its completion marker. The partial answer is incomplete."
                        )
        except httpx.TimeoutException as exc:
            raise ProviderError(
                "Model request timed out. Try a smaller installed model or check the runtime."
            ) from exc
        except httpx.HTTPError as exc:
            raise ProviderError(
                "Connection to the model runtime failed. No alternate provider was used."
            ) from exc
        except (TypeError, AttributeError, KeyError, ValueError) as exc:
            raise ProviderError(
                "Model runtime sent an invalid response structure."
            ) from exc

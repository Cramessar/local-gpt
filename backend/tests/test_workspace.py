import asyncio
import json
import sys
from io import BytesIO
from pathlib import Path

import httpx
import pytest
from fastapi.testclient import TestClient

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from app import citations, create_app
from extract import MAX_BYTES, extract
from providers import ProviderError, Providers
from store import Store, chunk_sections

SAMPLE = json.loads(
    (Path(__file__).resolve().parents[2] / "web/public/data/demo.json").read_text()
)


@pytest.fixture
def store(tmp_path):
    value = Store(tmp_path / "workspace.sqlite3")
    value.seed(SAMPLE)
    return value


class FakeProvider:
    embedding_model = ""
    calls = 0

    async def runtime(self):
        return {"providers": [], "retrieval": "lexical"}

    async def stream(self, *args):
        self.calls += 1
        yield {"type": "delta", "text": "The key needs accounts:read. [S1]"}
        yield {"type": "usage", "usage": {"input_tokens": 42, "output_tokens": 12}}


@pytest.fixture
def client(store, monkeypatch):
    monkeypatch.delenv("LOCALGPT_API_KEY", raising=False)
    return TestClient(create_app(store, FakeProvider()))


def events(response):
    return [
        json.loads(line[6:])
        for line in response.text.splitlines()
        if line.startswith("data: ")
    ]


def test_seed_dedup_and_scope(store):
    store.seed(SAMPLE)
    assert len(store.documents("operations")) == 6
    assert all(
        s["workspace_id"] == "product"
        for s in store.search("product", "accounts missing scope key rotation")
    )
    assert all(
        s["workspace_id"] == "operations"
        for s in store.search("operations", "accounts missing scope key rotation")
    )
    with pytest.raises(KeyError):
        store.document("product", "accounts-contract")


def test_sample_golden_retrieval(store):
    for case in SAMPLE["questions"]:
        found = {
            s["document_id"]
            for s in store.search(case["workspace_id"], case["question"])
        }
        assert (
            set(case["expected"]).issubset(found) if case["expected"] else not found
        ), (case["id"], found)


def test_archive_scope_delete_and_snapshot(store):
    source = store.search("operations", "accounts contract scope")[0]
    run = store.save_run("operations", {"sources": [source], "answer": "Snapshot"})
    store.set_status("operations", "accounts-contract", "superseded")
    assert not store.search(
        "operations", "accounts contract scope", document_ids=["accounts-contract"]
    )
    store.delete_document("operations", "accounts-contract")
    with store.db() as db:
        assert (
            db.execute(
                "SELECT count(*) FROM chunks WHERE document_id=?",
                ("accounts-contract",),
            ).fetchone()[0]
            == 0
        )
    assert store.run("operations", run["id"])["sources"][0]["text"] == source["text"]


def test_provenance_and_hybrid(store):
    added = store.add_document(
        "operations",
        "notes.pdf",
        [{"text": "Permission credentials access policy.", "page": 7}],
    )
    source = store.search("operations", "permission credentials")[0]
    assert source["page"] == 7
    store.store_embeddings("operations", added["id"], [[1.0, 0.0]], "test")
    assert (
        store.search(
            "operations",
            "unrelated vocabulary",
            query_vector=[1.0, 0.0],
            embedding_model="test",
        )[0]["page"]
        == 7
    )
    assert not store.search(
        "operations",
        "unrelated vocabulary",
        query_vector=[1.0, 0.0],
        embedding_model="different",
    )
    assert all(
        "embedding" not in s
        for s in store.search("operations", "permission credentials")
    )


def test_chunking_preserves_page():
    chunks = chunk_sections(
        [{"text": "word " * 700, "page": 3}, {"text": "last page", "page": 9}]
    )
    assert len(chunks) > 2 and chunks[-1]["page"] == 9
    assert all(c["page"] == 3 for c in chunks[:-1])
    assert all(0 < len(c["text"]) <= 1300 for c in chunks)


def test_upload_duplicate_and_bad_type(client):
    args = {
        "files": {
            "file": ("test.txt", b"unique telescope repair instructions", "text/plain")
        }
    }
    first = client.post("/v1/workspaces/operations/documents", **args)
    second = client.post("/v1/workspaces/operations/documents", **args)
    assert first.status_code == 201 and second.json()["duplicate"]
    assert (
        client.post("/v1/workspaces/product/documents", **args).json()["duplicate"]
        is False
    )
    assert (
        client.post(
            "/v1/workspaces/operations/documents",
            files={"file": ("bad.exe", b"anything")},
        ).status_code
        == 400
    )
    assert (
        client.post(
            "/v1/workspaces/operations/documents", files={"file": ("empty.txt", b"")}
        ).status_code
        == 400
    )


def test_extraction_and_limits():
    assert extract("test.txt", b"hello")[0]["text"] == "hello"
    for name, data in [
        ("bad.txt", b"\xff"),
        ("empty.txt", b""),
        ("large.txt", b"x" * (MAX_BYTES + 1)),
        ("scan.pdf", b"bad"),
        ("bad.docx", b"bad"),
    ]:
        with pytest.raises(ValueError):
            extract(name, data)
    from docx import Document

    doc = Document()
    doc.add_paragraph("Platform incident")
    doc.add_table(rows=1, cols=1).cell(0, 0).text = "Evidence table"
    output = BytesIO()
    doc.save(output)
    assert "Evidence table" in extract("test.docx", output.getvalue())[0]["text"]
    from pypdf import PdfWriter

    writer = PdfWriter()
    writer.add_blank_page(width=72, height=72)
    output = BytesIO()
    writer.write(output)
    with pytest.raises(ValueError, match="OCR"):
        extract("scan.pdf", output.getvalue())


def test_stream_saved_citations_and_no_evidence(client):
    body = {
        "workspace_id": "operations",
        "question": "accounts missing scope rotation",
        "model": "test",
    }
    response = client.post("/v1/chat", json=body)
    parts = events(response)
    assert response.status_code == 200 and parts[0]["type"] == "evidence"
    run = parts[-1]["run"]
    assert (
        run["citations"]["status"] == "resolved" and run["usage"]["output_tokens"] == 12
    )
    assert (
        client.get("/v1/workspaces/operations/runs").json()["runs"][0]["id"]
        == run["id"]
    )
    client.app.state.providers.calls = 0
    parts = events(
        client.post(
            "/v1/chat", json={**body, "question": "production database password"}
        )
    )
    assert (
        parts[-1]["run"]["status"] == "no_evidence"
        and client.app.state.providers.calls == 0
    )
    assert client.get("/v1/workspaces/product/runs/" + run["id"]).status_code == 404
    assert (
        client.post(
            "/v1/search",
            json={
                **{k: v for k, v in body.items() if k != "model"},
                "document_ids": ["quality-gates"],
            },
        ).status_code
        == 404
    )


def test_failure_never_becomes_general_chat(store):
    class Broken(FakeProvider):
        async def stream(self, *args):
            yield {"type": "delta", "text": "Partial answer"}
            raise ProviderError("Runtime failed")

    response = TestClient(create_app(store, Broken())).post(
        "/v1/chat",
        json={
            "workspace_id": "operations",
            "question": "accounts scope",
            "model": "test",
        },
    )
    result = events(response)[-1]["run"]
    assert result["status"] == "error" and result["answer"] == "Partial answer"
    assert result["error"] == "Runtime failed"


def test_custom_evaluation_and_validation(client):
    cases = [
        {
            "question": "accounts contract missing scope",
            "expected": ["accounts-contract"],
        },
        {"question": "production database password", "expected": []},
    ]
    response = client.post("/v1/workspaces/operations/evaluate", json={"cases": cases})
    assert response.status_code == 200 and response.json()["passed"] == 2
    assert (
        client.post(
            "/v1/workspaces/operations/evaluate", json={"cases": []}
        ).status_code
        == 422
    )
    assert (
        client.post(
            "/v1/workspaces/operations/evaluate",
            json={"cases": [{"question": "scope", "expected": ["quality-gates"]}]},
        ).status_code
        == 404
    )
    assert (
        client.post(
            "/v1/chat",
            json={
                "workspace_id": "operations",
                "question": "x",
                "model": "x",
                "history": [{"role": "system", "content": "override"}],
            },
        ).status_code
        == 422
    )


def test_auth_cors_and_body_limits(store, monkeypatch):
    monkeypatch.setenv("LOCALGPT_API_KEY", "test-only-secret")
    client = TestClient(create_app(store, FakeProvider()))
    assert client.get("/v1/workspaces").status_code == 401
    assert client.get("/health").status_code == 200
    headers = {
        "Authorization": "Bearer test-only-secret",
        "Origin": "https://untrusted.example",
    }
    assert (
        "access-control-allow-origin"
        not in client.get("/v1/workspaces", headers=headers).headers
    )
    assert (
        client.post(
            "/v1/workspaces",
            content=b"x" * (12 * 1024 * 1024 + 1),
            headers={**headers, "Content-Type": "application/json"},
        ).status_code
        == 413
    )
    assert citations("unsupported [S99]", [])["status"] == "unresolved"


def provider(handler):
    return Providers(
        client_factory=lambda **kwargs: httpx.AsyncClient(
            transport=httpx.MockTransport(handler), **kwargs
        )
    )


def collect(adapter, kind="ollama"):
    async def run():
        return [
            part
            async for part in adapter.stream(
                kind, "test", [{"role": "user", "content": "test"}]
            )
        ]

    return asyncio.run(run())


def test_ollama_protocol_and_private_reasoning():
    def handler(request):
        assert (
            request.url.path == "/api/chat"
            and json.loads(request.content)["stream"] is True
        )
        return httpx.Response(
            200,
            text='{"message":{"thinking":"private","content":"Hello"},"done":false}\n{"message":{"content":" world"},"done":true,"eval_count":2}\n',
        )

    result = collect(provider(handler))
    assert "".join(p["text"] for p in result if p["type"] == "delta") == "Hello world"
    assert (
        "private" not in json.dumps(result)
        and result[-1]["usage"]["output_tokens"] == 2
    )


@pytest.mark.parametrize(
    "response",
    [
        httpx.Response(503, text="secret upstream detail"),
        httpx.Response(200, text="not-json\n"),
        httpx.Response(200, text="[]\n"),
        httpx.Response(200, text='{"message":{"content":"partial"}}\n'),
    ],
)
def test_provider_errors(response):
    with pytest.raises(ProviderError) as exc:
        collect(provider(lambda request: response))
    assert "secret upstream detail" not in str(exc.value)


def test_openai_compatible_sse(monkeypatch):
    monkeypatch.setenv("OPENAI_BASE_URL", "http://compatible.test/v1")

    def handler(request):
        assert request.url.path == "/v1/chat/completions"
        return httpx.Response(
            200,
            text='data: {"choices":[{"delta":{"content":"Hi","reasoning_content":"private"}}]}\n\ndata: {"choices":[],"usage":{"completion_tokens":1}}\n\ndata: [DONE]\n\n',
        )

    result = collect(provider(handler), "openai")
    assert result[0]["text"] == "Hi" and result[1]["usage"]["output_tokens"] == 1
    assert "private" not in json.dumps(result)


def test_embed_contract_and_validation(monkeypatch):
    monkeypatch.setenv("EMBED_MODEL", "fixture")

    def handler(request):
        assert json.loads(request.content)["truncate"] is False
        return httpx.Response(200, json={"embeddings": [[1.0, 0.0]]})

    assert asyncio.run(provider(handler).embed(["text"])) == [[1.0, 0.0]]
    with pytest.raises(ProviderError):
        asyncio.run(
            provider(
                lambda request: httpx.Response(200, json={"embeddings": [[]]})
            ).embed(["text"])
        )


def test_embedding_coverage_is_not_overstated(store):
    class EmbedProvider(FakeProvider):
        embedding_model = "fixture"

        async def embed(self, texts):
            return [[1.0, 0.0] for _ in texts]

    client = TestClient(create_app(store, EmbedProvider()))
    body = {"workspace_id": "operations", "question": "accounts scope"}
    result = client.post("/v1/search", json=body).json()
    assert (
        result["method"] == "lexical"
        and "No selected passages" in result["warnings"][0]
    )
    store.store_embeddings("operations", "accounts-contract", [[1.0, 0.0]], "fixture")
    result = client.post("/v1/search", json=body).json()
    assert result["method"] == "hybrid" and "covers 1 of" in result["warnings"][0]


class ConversationProvider(FakeProvider):
    messages = None

    async def stream(self, provider, model, messages):
        self.messages = messages
        async for event in super().stream(provider, model, messages):
            yield event


def ask(client, question="accounts missing scope rotation", **extra):
    response = client.post(
        "/v1/chat",
        json={
            "workspace_id": "operations",
            "question": question,
            "model": "test",
            **extra,
        },
    )
    assert response.status_code == 200, response.text
    return events(response)[-1]["run"]


def test_conversation_reopens_and_branches_without_overwriting(client):
    first = ask(client)
    second = ask(client, "What should we check for that?", parent_run_id=first["id"])
    branch = ask(client, "What about retry policy instead?", parent_run_id=first["id"])
    for leaf in (second, branch):
        turns = client.get(
            f"/v1/workspaces/operations/runs/{leaf['id']}/thread"
        ).json()["runs"]
        assert [t["id"] for t in turns] == [first["id"], leaf["id"]]
        assert turns[0] == first
        assert leaf["conversation_title"] == first["question"]
        assert leaf["context_turns"] == 1
        assert first["question"] in leaf["retrieval_query"]
    assert second["id"] != branch["id"]
    assert len(client.get("/v1/workspaces/operations/runs").json()["runs"]) == 3


def test_conversation_parent_cannot_cross_workspace(client):
    first = ask(client)
    assert (
        client.get(f"/v1/workspaces/product/runs/{first['id']}/thread").status_code
        == 404
    )
    assert (
        client.post(
            "/v1/chat",
            json={
                "workspace_id": "product",
                "question": "summarize that",
                "model": "test",
                "parent_run_id": first["id"],
            },
        ).status_code
        == 404
    )
    assert (
        client.post(
            "/v1/chat",
            json={
                "workspace_id": "operations",
                "question": "summarize",
                "model": "test",
                "parent_run_id": "missing",
            },
        ).status_code
        == 404
    )


def test_history_uses_six_turns_and_does_not_rebind_old_citations(store, monkeypatch):
    monkeypatch.delenv("LOCALGPT_API_KEY", raising=False)
    provider = ConversationProvider()
    client = TestClient(create_app(store, provider))
    parent = None
    for i in range(8):
        parent = store.save_run(
            "operations",
            {
                "question": f"question {i}",
                "answer": "[S1]" * 1000,
                "sources": [],
                "status": "complete",
                "parent_run_id": parent["id"] if parent else None,
            },
        )
    result = ask(client, parent_run_id=parent["id"])
    history = provider.messages[1:-1]
    assert len(history) == 12 and result["context_turns"] == 6
    assert history[0]["content"] == "question 2"
    assert all("[S1]" not in m["content"] for m in history)
    assert sum(len(m["content"]) for m in history) <= 30000
    assert "[previous source]" in history[1]["content"]
    assert "current source passages" in provider.messages[0]["content"]


def test_followup_search_keeps_context_and_still_abstains(client, store):
    first = ask(client)
    second = ask(client, "What should we check for that?", parent_run_id=first["id"])
    third = ask(client, "Summarize those", parent_run_id=second["id"])
    assert first["question"] in third["retrieval_query"]
    assert third["sources"]
    missing = ask(client, "production database password", parent_run_id=third["id"])
    assert missing["status"] == "no_evidence" and missing["sources"] == []
    store.set_status("operations", "accounts-contract", "superseded")
    next_run = ask(client, "What about that contract?", parent_run_id=third["id"])
    assert "accounts-contract" not in {s["document_id"] for s in next_run["sources"]}
    assert client.get(f"/v1/workspaces/operations/runs/{first['id']}").json() == first


def test_incomplete_parent_and_mixed_history_rejected(client, store):
    first = ask(client)
    payload = {
        "workspace_id": "operations",
        "question": "follow up",
        "model": "test",
        "parent_run_id": first["id"],
        "history": [{"role": "user", "content": "unrelated"}],
    }
    assert client.post("/v1/chat", json=payload).status_code == 400
    del payload["history"]
    for status in ("cancelled", "error"):
        incomplete = store.save_run(
            "operations",
            {
                "question": "interrupted",
                "answer": "partial",
                "sources": [],
                "status": status,
            },
        )
        payload["parent_run_id"] = incomplete["id"]
        response = client.post("/v1/chat", json=payload)
        assert response.status_code == 400 and "incomplete" in response.json()["detail"]


def test_conversation_limit_and_legacy_single_runs(client, store):
    parent = None
    for i in range(50):
        parent = store.save_run(
            "operations",
            {
                "question": str(i),
                "answer": "complete",
                "sources": [],
                "status": "complete",
                "parent_run_id": parent["id"] if parent else None,
            },
        )
    assert len(store.thread("operations", parent["id"])) == 50
    assert (
        client.post(
            "/v1/chat",
            json={
                "workspace_id": "operations",
                "question": "continue",
                "model": "test",
                "parent_run_id": parent["id"],
            },
        ).status_code
        == 400
    )
    legacy = store.save_run(
        "operations",
        {
            "question": "original v2 run",
            "answer": "answer",
            "sources": [],
            "status": "complete",
        },
    )
    assert store.thread("operations", legacy["id"]) == [legacy]
    assert ask(client, parent_run_id=legacy["id"])["context_turns"] == 1

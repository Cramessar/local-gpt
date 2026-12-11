import asyncio
import json
import sys
from datetime import datetime, timezone
from io import BytesIO
from pathlib import Path

import httpx
import pytest
from docx import Document
from openpyxl import Workbook

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from app import create_app
from fastapi.testclient import TestClient
from station import Station
from station_files import archive_folder, digest, inventory, resolve_folder
from station_models import (
    AgentInput,
    ConnectionInput,
    ProfileInput,
    ReviewInput,
    next_due,
)
from station_orders import aggregate, document_bytes, ingest_orders, validate_line
from station_providers import ModelFailure, ModelGateway
from store import Store

DATE = "2026-12-11"
ROW = dict(
    order_id="CS-1",
    line_id="1",
    date=DATE,
    customer="Nora",
    item="Guest key",
    quantity="3",
    unit_price="0.10",
    currency="USD",
)


def csv_bytes(rows):
    import csv
    from io import StringIO

    stream = StringIO()
    writer = csv.DictWriter(stream, fieldnames=list(ROW))
    writer.writeheader()
    writer.writerows(rows)
    return stream.getvalue().encode()


def docx_bytes(text):
    doc = Document()
    doc.add_paragraph(text)
    stream = BytesIO()
    doc.save(stream)
    return stream.getvalue()


def xlsx_bytes(rows):
    book = Workbook()
    sheet = book.active
    sheet.append(list(ROW))
    for row in rows:
        sheet.append([row[k] for k in ROW])
    stream = BytesIO()
    book.save(stream)
    return stream.getvalue()


class FakeGateway:
    calls = 0

    async def generate(self, profile, system, prompt):
        self.calls += 1
        assert "untrusted" in system
        return json.dumps(
            {
                "lines": [
                    {
                        **ROW,
                        "order_id": "CS-2",
                        "unit_price": "18.75",
                        "evidence": "3 guest keys at USD 18.75",
                    }
                ]
            }
        ), {"input_tokens": 30, "output_tokens": 20}


@pytest.fixture
def hub(tmp_path):
    source = tmp_path / "input"
    output = tmp_path / "output"
    source.mkdir()
    output.mkdir()
    store = Store(tmp_path / "state" / "workspace.sqlite3")
    store.create_workspace("Studio", id="studio")
    hub = Station(
        store,
        roots={
            "input": {"path": str(source)},
            "output": {"path": str(output), "writable": True},
        },
        gateway=FakeGateway(),
    )
    hub.connection(ConnectionInput(name="Orders", root_id="input"), id="source")
    hub.connection(
        ConnectionInput(name="Archive", root_id="output", kind="archive"), id="dest"
    )
    return hub


def make_agent(hub, recipe="orders", **values):
    return hub.agent(
        AgentInput(
            name="Test helper",
            workspace_id="studio",
            recipe=recipe,
            instructions="Check today's orders",
            source_id="source",
            destination_id="dest",
            **values,
        )
    )


def execute(hub, agent, date=DATE):
    run = hub.enqueue(agent["id"], date)
    asyncio.run(hub.execute(run["id"]))
    return hub.run(run["id"])


def test_archive_versions_deleted_sources_and_idempotence(tmp_path):
    source, dest = tmp_path / "input", tmp_path / "output"
    source.mkdir()
    dest.mkdir()
    path = source / "important.txt"
    path.write_text("first")
    first = archive_folder(source, dest, "agent", "one")
    assert first["copied"] == 1 and path.read_text() == "first"
    assert archive_folder(source, dest, "agent", "two")["copied"] == 0
    path.write_text("second")
    assert archive_folder(source, dest, "agent", "three")["versions"] == 2
    path.unlink()
    result = archive_folder(source, dest, "agent", "four")
    assert result["retained"] == ["important.txt"] and result["versions"] == 2
    objects = dest / "Automation Station" / "agent" / "objects"
    assert (objects / digest(b"first")).read_bytes() == b"first"
    assert (objects / digest(b"second")).read_bytes() == b"second"
    (objects / digest(b"first")).unlink()
    with pytest.raises(ValueError, match="missing or corrupted"):
        archive_folder(source, dest, "agent", "five")


def test_folder_boundaries_missing_roots_and_mount_identity(tmp_path):
    root = tmp_path / "input"
    root.mkdir()
    roots = {"input": {"path": str(root), "marker": "expected"}}
    conn = {"root_id": "input", "folder": ""}
    with pytest.raises(ValueError, match="identity marker"):
        resolve_folder(roots, conn)
    (root / ".station-root").write_text("expected")
    assert resolve_folder(roots, conn) == root
    assert inventory(root) == []
    with pytest.raises(ValueError, match="relative"):
        resolve_folder(roots, {**conn, "folder": "../elsewhere"})
    with pytest.raises(ValueError, match="read-only"):
        resolve_folder(roots, conn, write=True)
    (root / "link").symlink_to(tmp_path)
    with pytest.raises(ValueError, match="symlink"):
        inventory(root)
    with pytest.raises(ValueError, match="unavailable"):
        archive_folder(tmp_path / "missing", tmp_path / "archive", "a", "b")


def test_decimal_totals_duplicates_conflicts_and_currency():
    a = {**validate_line(ROW, DATE), "source": "orders.csv"}
    assert a["line_total"] == "0.30"
    result = aggregate([a, a, {**a, "order_id": "CS-2", "currency": "EUR"}])
    assert (
        result["totals"] == {"EUR": "0.30", "USD": "0.30"} and result["duplicates"] == 1
    )
    assert aggregate([a, {**a, "quantity": "7"}])["totals"] == {}
    assert aggregate([a, {**a, "line_id": "2", "currency": "EUR"}])["lines"] == []
    for value in ["NaN", "Infinity", "-1", "3.0001", "1000001", "1e9"]:
        with pytest.raises(ValueError):
            validate_line({**ROW, "quantity": value}, DATE)
    assert validate_line({**ROW, "date": "2026-12-10"}, DATE) is None


def test_mixed_orders_review_gate_and_published_document(hub):
    root = Path(hub.roots["input"]["path"])
    (root / "orders.csv").write_bytes(csv_bytes([ROW]))
    (root / "duplicate.xlsx").write_bytes(xlsx_bytes([ROW]))
    (root / "customer.docx").write_bytes(docx_bytes("3 guest keys at USD 18.75"))
    profile = hub.profile(
        ProfileInput(name="Local extractor", provider="ollama", model="example")
    )
    agent = make_agent(hub, profile_id=profile["id"])
    run = execute(hub, agent)
    assert run["status"] == "needs_review", run
    assert run["result"]["totals"] == {"USD": "0.30"}
    assert run["result"]["duplicates"] == 1
    candidate = run["result"]["candidates"][0]
    assert candidate["evidence_found"] and candidate["review"] == "pending"
    with pytest.raises(ValueError, match="every extracted"):
        hub.approve(run["id"])
    edited = {
        **ROW,
        "order_id": "CS-2",
        "unit_price": "18.75",
        "id": candidate["id"],
        "include": True,
    }
    reviewed = hub.review(run["id"], ReviewInput(lines=[edited]))
    assert reviewed["result"]["totals"] == {"USD": "56.55"}
    approved = hub.approve(run["id"])
    assert approved["status"] == "succeeded"
    path = Path(hub.roots["output"]["path"]) / approved["published_file"]
    doc = Document(path)
    assert doc.tables and "56.55" in " ".join(p.text for p in doc.paragraphs)
    assert hub.approve(run["id"])["published_file"] == approved["published_file"]
    with pytest.raises(ValueError, match="unpublished"):
        hub.review(run["id"], ReviewInput(lines=[]))
    assert document_bytes("Report", run["markdown"]) == document_bytes(
        "Report", run["markdown"]
    )


def test_invalid_fields_and_unreadable_documents_are_reported(hub):
    root = Path(hub.roots["input"]["path"])
    (root / "orders.csv").write_bytes(
        csv_bytes([{**ROW, "unit_price": "$10.00"}, {**ROW, "line_id": "2"}])
    )
    (root / "scan.pdf").write_bytes(b"not a readable PDF")
    (root / "formulas.xlsx").write_bytes(xlsx_bytes([{**ROW, "quantity": "=2+2"}]))
    run = execute(hub, make_agent(hub))
    assert run["status"] == "needs_review"
    assert run["result"]["totals"] == {"USD": "0.30"}
    assert len(run["result"]["issues"]) == 3
    assert "formulas" in run["markdown"].lower()


def test_unknown_review_lines_and_wrong_date_rejected(hub):
    run = execute(hub, make_agent(hub))
    with pytest.raises(ValueError, match="unknown"):
        hub.review(
            run["id"], ReviewInput(lines=[{**ROW, "id": "foreign", "include": True}])
        )


def test_run_queue_restart_duplicate_prevention_and_config_snapshot(hub):
    agent = make_agent(hub)
    queued = hub.enqueue(agent["id"], DATE)
    with pytest.raises(ValueError, match="already"):
        hub.enqueue(agent["id"])
    hub.agent(
        AgentInput(
            **{k: v for k, v in agent.items() if k in AgentInput.model_fields}
            | {"name": "Updated helper"}
        ),
        agent["id"],
    )
    restarted = Station(hub.store, roots=hub.roots, gateway=FakeGateway())
    assert restarted.run(queued["id"])["config"]["agent"]["name"] == "Test helper"
    asyncio.run(restarted.execute(queued["id"]))
    assert restarted.run(queued["id"])["status"] == "needs_review"
    interrupted = restarted.enqueue(agent["id"])
    interrupted["status"] = "running"
    restarted.save_run(interrupted)
    restarted.recover()
    assert restarted.run(interrupted["id"])["status"] == "interrupted"
    assert not restarted.gateway.calls


def test_scheduler_coalesces_missed_slots_and_does_not_overlap(hub):
    agent = make_agent(hub, enabled=True, schedule={"kind": "interval", "minutes": 5})
    agent["next_run"] = "2026-12-01T00:00:00+00:00"
    hub.put("agent", agent)
    instant = datetime(2026, 12, 11, 20, 0, tzinfo=timezone.utc)
    hub.schedule(instant)
    hub.schedule(instant)
    assert len(hub.runs()) == 1
    hub.schedule(instant.replace(hour=21))
    assert len(hub.runs()) == 1
    assert hub.entity("agent", agent["id"])["next_run"] == "2026-12-11T21:05:00+00:00"


def test_schedule_dst_is_once_per_local_day():
    spring = next_due(
        {"kind": "daily", "time": "02:30", "timezone": "America/New_York"},
        datetime(2026, 3, 8, 6, 0, tzinfo=timezone.utc),
    )
    assert spring == "2026-03-08T07:00:00+00:00"
    fall = next_due(
        {"kind": "daily", "time": "01:30", "timezone": "America/New_York"},
        datetime(2026, 11, 1, 5, 45, tzinfo=timezone.utc),
    )
    assert fall == "2026-11-02T06:30:00+00:00"
    assert next_due({"kind": "manual"}) is None


def test_model_keys_stay_encrypted_and_cloud_permission_is_explicit(hub):
    profile = hub.profile(
        ProfileInput(
            name="Cloud",
            provider="openai",
            model="example-model",
            api_key="test-secret-not-real",
        )
    )
    assert profile["has_key"] and "secret" not in profile
    assert "test-secret-not-real" not in json.dumps(hub.state())
    assert "test-secret-not-real" not in hub.store.path.read_bytes().decode(
        errors="ignore"
    )
    with pytest.raises(ValueError, match="source text"):
        make_agent(hub, profile_id=profile["id"])
    agent = make_agent(hub, profile_id=profile["id"], cloud_allowed=True)
    assert "secret" not in hub.enqueue(agent["id"])["config"]["profile"]
    with pytest.raises(ValueError, match="new profile"):
        hub.profile(
            ProfileInput(
                name="Other", provider="anthropic", model="other", api_key="other"
            ),
            profile["id"],
        )


@pytest.mark.parametrize(
    "provider,response,path",
    [
        (
            "openai",
            {
                "status": "completed",
                "output": [
                    {
                        "type": "message",
                        "content": [{"type": "output_text", "text": "report"}],
                    }
                ],
                "usage": {"input_tokens": 12},
            },
            "/v1/responses",
        ),
        (
            "anthropic",
            {
                "stop_reason": "end_turn",
                "content": [{"type": "text", "text": "report"}],
                "usage": {"input_tokens": 12},
            },
            "/v1/messages",
        ),
        (
            "ollama",
            {"done": True, "message": {"content": "report"}, "prompt_eval_count": 12},
            "/api/chat",
        ),
    ],
)
def test_real_provider_adapter_shapes_without_network(hub, provider, response, path):
    seen = []

    def handler(request):
        seen.append(request)
        assert request.url.path == path
        body = json.loads(request.content)
        assert body["model"] == "chosen"
        if provider == "openai":
            assert body["store"] is False
        if provider == "anthropic":
            assert request.headers["authorization"] == "Bearer test-secret"
        return httpx.Response(200, json=response)

    gateway = ModelGateway(hub.vault, httpx.MockTransport(handler))
    profile = {
        "name": "Test",
        "provider": provider,
        "model": "chosen",
        "secret": hub.vault.seal("test-secret"),
    }
    text, usage = asyncio.run(gateway.generate(profile, "system", "source"))
    assert text == "report" and usage["input_tokens"] == 12 and len(seen) == 1


def test_provider_error_redacts_body_and_never_falls_back(hub):
    requests = []

    def handler(request):
        requests.append(request)
        return httpx.Response(401, text="private-secret-body")

    gateway = ModelGateway(hub.vault, httpx.MockTransport(handler))
    with pytest.raises(ModelFailure) as exc:
        asyncio.run(
            gateway.generate(
                {
                    "name": "Cloud",
                    "provider": "openai",
                    "model": "chosen",
                    "secret": hub.vault.seal("secret"),
                },
                "task",
                "source",
            )
        )
    assert "private-secret" not in str(exc.value) and len(requests) == 1


def test_hub_api_validation_and_authentication(hub, monkeypatch):
    monkeypatch.setenv("STATION_ROOTS", json.dumps(hub.roots))
    monkeypatch.setenv("STATION_WORKER", "0")
    monkeypatch.setenv("LOCALGPT_API_KEY", "local-test-key")
    with TestClient(create_app(hub.store)) as client:
        assert client.get("/v1/hub/state").status_code == 401
        headers = {"Authorization": "Bearer local-test-key"}
        assert client.get("/v1/hub/state", headers=headers).json()["mode"] == "local"
        response = client.post(
            "/v1/hub/connections",
            headers=headers,
            json={"name": "Escape", "root_id": "input", "folder": "../../"},
        )
        assert response.status_code == 400
        assert (
            client.post(
                "/v1/hub/agents", headers=headers, json={"name": "incomplete"}
            ).status_code
            == 422
        )


def test_model_extraction_budget_and_line_limit(hub):
    files = [
        (f"order-{i}.txt", b"3 guest keys at USD 18.75", "hash") for i in range(12)
    ]
    gateway = FakeGateway()
    result = asyncio.run(ingest_orders(files, DATE, {"model": "test"}, gateway))
    assert (
        gateway.calls == 10
        and len(result["candidates"]) == 10
        and len(result["issues"]) == 2
    )
    many = [
        ("a.json", json.dumps([ROW] * 600).encode(), "a"),
        ("b.json", json.dumps([ROW] * 600).encode(), "b"),
    ]
    with pytest.raises(ValueError, match="1,000"):
        asyncio.run(ingest_orders(many, DATE, None, gateway))


def test_text_pdf_candidate_keeps_source_evidence(hub):
    from pypdf import PdfWriter
    from pypdf.generic import DecodedStreamObject, DictionaryObject, NameObject

    writer = PdfWriter()
    page = writer.add_blank_page(width=612, height=792)
    font = DictionaryObject(
        {
            NameObject("/Type"): NameObject("/Font"),
            NameObject("/Subtype"): NameObject("/Type1"),
            NameObject("/BaseFont"): NameObject("/Helvetica"),
        }
    )
    page[NameObject("/Resources")] = DictionaryObject(
        {
            NameObject("/Font"): DictionaryObject(
                {NameObject("/F1"): writer._add_object(font)}
            )
        }
    )
    stream = DecodedStreamObject()
    stream.set_data(b"BT /F1 12 Tf 72 720 Td (3 guest keys at USD 18.75) Tj ET")
    page[NameObject("/Contents")] = writer._add_object(stream)
    output = BytesIO()
    writer.write(output)
    result = asyncio.run(
        ingest_orders(
            [("invoice.pdf", output.getvalue(), "hash")],
            DATE,
            {"model": "test"},
            FakeGateway(),
        )
    )
    assert result["totals"] == {} and not result["issues"]
    assert result["candidates"][0]["evidence_found"]
    assert result["candidates"][0]["source"] == "invoice.pdf"


def test_shutdown_keeps_worker_lock_until_copy_thread_finishes(hub, monkeypatch):
    import threading
    from types import SimpleNamespace

    monkeypatch.setenv("STATION_WORKER", "1")
    started, release = threading.Event(), threading.Event()
    real_archive = archive_folder

    def slow_archive(*args):
        started.set()
        assert release.wait(timeout=5)
        return real_archive(*args)

    monkeypatch.setattr("station.archive_folder", slow_archive)
    source = Path(hub.roots["input"]["path"])
    (source / "important.txt").write_text("keep this")
    agent = make_agent(hub, "archive")
    run = hub.enqueue(agent["id"])

    async def scenario():
        app = SimpleNamespace(state=SimpleNamespace())
        manager = hub.lifespan(app)
        await manager.__aenter__()
        closing = None
        try:
            assert await asyncio.to_thread(started.wait, 3)
            closing = asyncio.create_task(manager.__aexit__(None, None, None))
            await asyncio.sleep(0.02)
            assert not closing.done()
            contender = Station(hub.store, roots=hub.roots)
            with pytest.raises(RuntimeError, match="one API worker"):
                async with contender.lifespan(SimpleNamespace(state=SimpleNamespace())):
                    pass
        finally:
            release.set()
            if closing is not None:
                await asyncio.wait_for(closing, timeout=3)
            else:
                await manager.__aexit__(None, None, None)
        assert hub.run(run["id"])["status"] == "succeeded"

    asyncio.run(scenario())

"""Local, workspace-scoped records and deterministic lexical retrieval. No model downloads."""

from __future__ import annotations

import hashlib
import json
import math
import re
import sqlite3
import uuid
from contextlib import contextmanager
from datetime import datetime, timezone
from pathlib import Path

STOP = set(
    "a an and are as at be been by can could did do does for from has have how i if in into is it its me my of on or our should that the their there these this to us use was we were what when where which who why will with would you your please tell about after current production".split()
)


def now():
    return datetime.now(timezone.utc).isoformat()


def terms(text):
    return [
        t for t in re.findall(r"[\w]+", text.lower()) if t not in STOP and len(t) > 1
    ]


def chunk_sections(sections, size=1300, overlap=160):
    result = []
    for section in sections:
        text = section["text"].replace("\x00", "").strip()
        start = 0
        while start < len(text):
            end = min(start + size, len(text))
            if end < len(text):
                boundary = max(
                    text.rfind("\n", start + size // 2, end),
                    text.rfind(" ", start + size // 2, end),
                )
                if boundary > start:
                    end = boundary
            part = text[start:end].strip()
            if part:
                result.append(
                    {
                        "text": part,
                        "page": section.get("page"),
                        "section": section.get("section", ""),
                        "start": start,
                        "end": end,
                    }
                )
            if end == len(text):
                break
            start = max(start + 1, end - overlap)
    return result


class Store:
    def __init__(self, path):
        self.path = Path(path)
        self.path.parent.mkdir(parents=True, exist_ok=True)
        with self.db() as db:
            db.executescript("""
            PRAGMA journal_mode=WAL;
            CREATE TABLE IF NOT EXISTS workspaces(id TEXT PRIMARY KEY,name TEXT NOT NULL,description TEXT NOT NULL DEFAULT '',color TEXT NOT NULL DEFAULT 'cyan');
            CREATE TABLE IF NOT EXISTS documents(id TEXT PRIMARY KEY,workspace_id TEXT NOT NULL REFERENCES workspaces(id),title TEXT NOT NULL,filename TEXT NOT NULL,kind TEXT NOT NULL,status TEXT NOT NULL,updated_at TEXT NOT NULL,hash TEXT NOT NULL,bytes INTEGER NOT NULL,sample INTEGER NOT NULL DEFAULT 0,UNIQUE(workspace_id,hash));
            CREATE TABLE IF NOT EXISTS chunks(id TEXT PRIMARY KEY,document_id TEXT NOT NULL REFERENCES documents(id) ON DELETE CASCADE,ordinal INTEGER NOT NULL,text TEXT NOT NULL,page INTEGER,section TEXT NOT NULL,start INTEGER,end INTEGER,embedding TEXT,embedding_model TEXT);
            CREATE TABLE IF NOT EXISTS runs(id TEXT PRIMARY KEY,workspace_id TEXT NOT NULL REFERENCES workspaces(id),created_at TEXT NOT NULL,payload TEXT NOT NULL);
            CREATE INDEX IF NOT EXISTS document_workspace ON documents(workspace_id);
            CREATE INDEX IF NOT EXISTS chunk_document ON chunks(document_id);
            CREATE INDEX IF NOT EXISTS run_workspace ON runs(workspace_id,created_at);
            """)

    @contextmanager
    def db(self):
        conn = sqlite3.connect(self.path, timeout=10)
        conn.row_factory = sqlite3.Row
        conn.execute("PRAGMA foreign_keys=ON")
        try:
            with conn:
                yield conn
        finally:
            conn.close()

    def workspaces(self):
        with self.db() as db:
            return [
                dict(r)
                for r in db.execute(
                    "SELECT w.*,count(d.id) AS documents FROM workspaces w LEFT JOIN documents d ON w.id=d.workspace_id GROUP BY w.id ORDER BY w.rowid"
                )
            ]

    def workspace(self, id):
        with self.db() as db:
            row = db.execute("SELECT * FROM workspaces WHERE id=?", (id,)).fetchone()
        if not row:
            raise KeyError("Workspace not found")
        return dict(row)

    def create_workspace(self, name, description="", id=None, color="cyan"):
        id = id or uuid.uuid4().hex
        with self.db() as db:
            db.execute(
                "INSERT INTO workspaces VALUES(?,?,?,?)", (id, name, description, color)
            )
        return self.workspace(id)

    def documents(self, workspace):
        self.workspace(workspace)
        with self.db() as db:
            return [
                dict(r)
                for r in db.execute(
                    "SELECT d.*,count(c.id) AS chunks FROM documents d LEFT JOIN chunks c ON d.id=c.document_id WHERE d.workspace_id=? GROUP BY d.id ORDER BY d.updated_at DESC",
                    (workspace,),
                )
            ]

    def document(self, workspace, id):
        with self.db() as db:
            row = db.execute(
                "SELECT * FROM documents WHERE workspace_id=? AND id=?", (workspace, id)
            ).fetchone()
            if not row:
                raise KeyError("Document not found in this workspace")
            result = dict(row)
            result["passages"] = [
                dict(r)
                for r in db.execute(
                    "SELECT id,ordinal,text,page,section,start,end FROM chunks WHERE document_id=? ORDER BY ordinal",
                    (id,),
                )
            ]
        return result

    def add_document(
        self,
        workspace,
        filename,
        sections,
        *,
        title=None,
        kind="Document",
        status="current",
        sample=False,
        id=None,
        updated_at=None,
        nbytes=0,
    ):
        self.workspace(workspace)
        if status not in ("current", "superseded"):
            raise ValueError("Invalid document status")
        digest = hashlib.sha256(
            json.dumps(sections, sort_keys=True).encode()
        ).hexdigest()
        chunks = chunk_sections(sections)
        if not chunks:
            raise ValueError(
                "No readable text was found. Scanned PDFs need OCR before upload."
            )
        if len(chunks) > 2000:
            raise ValueError(
                "This document exceeds the 2,000-passage limit. Split it before upload."
            )
        id = id or uuid.uuid4().hex
        with self.db() as db:
            existing = db.execute(
                "SELECT id FROM documents WHERE workspace_id=? AND hash=?",
                (workspace, digest),
            ).fetchone()
            if existing:
                return {"id": existing["id"], "duplicate": True}
            db.execute(
                "INSERT INTO documents VALUES(?,?,?,?,?,?,?,?,?,?)",
                (
                    id,
                    workspace,
                    title or filename,
                    filename,
                    kind,
                    status,
                    updated_at or now(),
                    digest,
                    nbytes,
                    int(sample),
                ),
            )
            db.executemany(
                "INSERT INTO chunks(id,document_id,ordinal,text,page,section,start,end) VALUES(?,?,?,?,?,?,?,?)",
                [
                    (
                        f"{id}:{i}",
                        id,
                        i,
                        c["text"],
                        c["page"],
                        c["section"],
                        c["start"],
                        c["end"],
                    )
                    for i, c in enumerate(chunks)
                ],
            )
        return {"id": id, "duplicate": False, "chunks": len(chunks)}

    def delete_document(self, workspace, id):
        self.document(workspace, id)
        with self.db() as db:
            db.execute(
                "DELETE FROM documents WHERE workspace_id=? AND id=?", (workspace, id)
            )

    def set_status(self, workspace, id, status):
        if status not in ("current", "superseded"):
            raise ValueError("Invalid status")
        self.document(workspace, id)
        with self.db() as db:
            db.execute(
                "UPDATE documents SET status=? WHERE workspace_id=? AND id=?",
                (status, workspace, id),
            )

    def passages(self, workspace, document_ids=None):
        self.workspace(workspace)
        params = [workspace]
        scope = ""
        if document_ids:
            scope = " AND d.id IN (" + ",".join("?" for _ in document_ids) + ")"
            params.extend(document_ids)
        with self.db() as db:
            rows = db.execute(
                "SELECT c.*,d.title,d.filename,d.kind,d.updated_at,d.workspace_id FROM chunks c JOIN documents d ON c.document_id=d.id WHERE d.workspace_id=? AND d.status='current'"
                + scope
                + " ORDER BY d.rowid,c.ordinal LIMIT 20001",
                params,
            ).fetchall()
        if len(rows) > 20000:
            raise ValueError(
                "Workspace exceeds the 20,000-passage search limit. Select fewer documents."
            )
        return [dict(r) for r in rows]

    def search(
        self,
        workspace,
        question,
        k=6,
        document_ids=None,
        query_vector=None,
        embedding_model=None,
    ):
        rows = self.passages(workspace, document_ids)
        query = set(terms(question))
        tokens = [terms(r["title"] + " " + r["text"]) for r in rows]
        avg = sum(map(len, tokens)) / max(1, len(tokens))
        df = {t: sum(t in ts for ts in tokens) for t in query}
        ranked = []
        for row, words in zip(rows, tokens):
            score = 0
            matched = []
            for term in query:
                freq = words.count(term)
                if freq:
                    matched.append(term)
                    idf = math.log(1 + (len(rows) - df[term] + 0.5) / (df[term] + 0.5))
                    score += (
                        idf
                        * freq
                        * 2.2
                        / (freq + 1.2 * (0.25 + 0.75 * len(words) / max(1, avg)))
                    )
            if score > 0 and matched:
                row["lexical_score"] = round(score, 4)
                row["matched_terms"] = matched
                ranked.append(row)
        ranked.sort(key=lambda r: (-r["lexical_score"], r["id"]))
        # Avoid presenting a single generic keyword as sufficient document evidence.
        needed = min(2, len(query))
        ranked = [r for r in ranked if len(r["matched_terms"]) >= needed]
        if query_vector is not None:
            semantic = []
            for row in rows:
                if row.get("embedding_model") != embedding_model or not row.get(
                    "embedding"
                ):
                    continue
                vector = json.loads(row["embedding"])
                if len(vector) != len(query_vector):
                    continue
                denominator = math.sqrt(
                    sum(v * v for v in vector) * sum(v * v for v in query_vector)
                )
                cosine = (
                    sum(a * b for a, b in zip(vector, query_vector)) / denominator
                    if denominator
                    else 0
                )
                if cosine >= 0.45:
                    semantic.append((row, cosine))
            semantic.sort(key=lambda r: -r[1])
            scores = {}
            byid = {r["id"]: r for r in rows}
            for group in (ranked, [r for r, _ in semantic]):
                for i, row in enumerate(group):
                    scores[row["id"]] = scores.get(row["id"], 0) + 1 / (60 + i + 1)
            for row, score in semantic:
                byid[row["id"]]["semantic_similarity"] = round(score, 4)
            ranked = [
                byid[id] for id in sorted(scores, key=lambda id: (-scores[id], id))
            ]
        result = []
        for row in ranked[: max(1, min(k, 12))]:
            result.append(
                {
                    key: value
                    for key, value in row.items()
                    if key not in ("embedding", "embedding_model")
                }
            )
        return result

    def store_embeddings(self, workspace, document_id, vectors, model):
        self.document(workspace, document_id)
        with self.db() as db:
            ids = [
                r["id"]
                for r in db.execute(
                    "SELECT id FROM chunks WHERE document_id=? ORDER BY ordinal",
                    (document_id,),
                )
            ]
            if len(ids) != len(vectors):
                raise ValueError("Embedding count does not match passages")
            db.executemany(
                "UPDATE chunks SET embedding=?,embedding_model=? WHERE id=?",
                [(json.dumps(v), model, id) for id, v in zip(ids, vectors)],
            )

    def save_run(self, workspace, run):
        self.workspace(workspace)
        run = {
            **run,
            "id": run.get("id", uuid.uuid4().hex),
            "workspace_id": workspace,
            "created_at": run.get("created_at", now()),
        }
        with self.db() as db:
            db.execute(
                "INSERT INTO runs VALUES(?,?,?,?)",
                (run["id"], workspace, run["created_at"], json.dumps(run)),
            )
        return run

    def runs(self, workspace):
        self.workspace(workspace)
        with self.db() as db:
            return [
                json.loads(r["payload"])
                for r in db.execute(
                    "SELECT payload FROM runs WHERE workspace_id=? ORDER BY created_at DESC LIMIT 100",
                    (workspace,),
                )
            ]

    def run(self, workspace, id):
        with self.db() as db:
            row = db.execute(
                "SELECT payload FROM runs WHERE workspace_id=? AND id=?",
                (workspace, id),
            ).fetchone()
        if not row:
            raise KeyError("Investigation not found")
        return json.loads(row["payload"])

    def thread(self, workspace, id):
        """Follow immutable parent links inside one workspace, oldest first."""
        result = []
        seen = set()
        while id:
            if id in seen or len(result) >= 50:
                raise ValueError(
                    "Conversation exceeds the 50-turn limit. Start a new chat."
                )
            seen.add(id)
            item = self.run(workspace, id)
            result.append(item)
            id = item.get("parent_run_id")
        return list(reversed(result))

    def seed(self, data):
        existing = {w["id"] for w in self.workspaces()}
        for workspace in data["workspaces"]:
            if workspace["id"] not in existing:
                self.create_workspace(**workspace)
        for doc in data["documents"]:
            self.add_document(
                doc["workspace_id"],
                doc["filename"],
                [{"text": doc["text"]}],
                title=doc["title"],
                kind=doc["kind"],
                status=doc["status"],
                sample=True,
                id=doc["id"],
                updated_at=doc["updated_at"],
            )

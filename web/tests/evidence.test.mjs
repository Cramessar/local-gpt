import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  retrieve,
  chunks,
  citationStatus,
  exportRun,
  readEvents,
} from "../src/lib/evidence.mjs";
const data = JSON.parse(
  readFileSync(new URL("../public/data/demo.json", import.meta.url)),
);
test("sample checks find their expected documents and unknown question has no evidence", () => {
  for (const q of data.questions) {
    const found = retrieve(
      data.documents.filter((d) => d.workspace_id === q.workspace_id),
      q.question,
    ).map((s) => s.document_id);
    assert.ok(
      q.expected.length
        ? q.expected.every((id) => found.includes(id))
        : found.length === 0,
      q.id + ": " + found.join(","),
    );
  }
});
test("archived and unselected documents cannot enter context", () => {
  const sources = retrieve(data.documents, "retry idempotency 429", 6, [
    "retry-policy",
  ]);
  assert.ok(sources.length);
  assert.ok(sources.every((s) => s.document_id === "retry-policy"));
  assert.ok(
    !retrieve(data.documents, "legacy retry unlimited").some(
      (s) => s.document_id === "legacy-retry",
    ),
  );
});
test("chunks overlap without losing the final paragraph", () => {
  const result = chunks({
    id: "test",
    title: "test",
    text: "content ".repeat(500) + "END",
  });
  assert.ok(result.length > 1);
  assert.ok(result.at(-1).text.endsWith("END"));
  assert.ok(result.every((r) => r.text.length <= 1300));
});
test("citation status distinguishes references from truth", () => {
  assert.equal(
    citationStatus("Fact [S1]", [{ citation: "S1" }]).status,
    "resolved",
  );
  assert.equal(
    citationStatus("Fact [S99]", [{ citation: "S1" }]).status,
    "unresolved",
  );
  assert.equal(citationStatus("No citation", []).status, "missing");
});
test("export retains sample provenance and source snapshot", () => {
  const exported = exportRun({
    question: "Why?",
    created_at: "2026-12-11",
    provider: "demo",
    status: "complete",
    answer: "Sample [S1]",
    sources: [
      {
        id: "doc:0",
        citation: "S1",
        title: "Evidence",
        filename: "file.txt",
        text: "Exact source",
      },
    ],
  });
  assert.match(exported, /no model inference/);
  assert.match(exported, /Exact source/);
});
test("SSE survives arbitrary byte boundaries and detects early EOF", async () => {
  const text =
    'data: {"type":"delta","text":"café"}\n\ndata: {"type":"done","run":{}}\n\n';
  const bytes = new TextEncoder().encode(text);
  const response = new Response(
    new ReadableStream({
      start(c) {
        for (const b of bytes) c.enqueue(new Uint8Array([b]));
        c.close();
      },
    }),
  );
  const events = [];
  await readEvents(response, (e) => events.push(e));
  assert.equal(events[0].text, "café");
  assert.equal(events[1].type, "done");
  await assert.rejects(
    () =>
      readEvents(
        new Response('data: {"type":"delta","text":"partial"}\n\n'),
        () => {},
      ),
    /ended early/,
  );
});

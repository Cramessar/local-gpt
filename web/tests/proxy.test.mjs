import test from "node:test";
import assert from "node:assert/strict";
import { Readable } from "node:stream";
import { EventEmitter } from "node:events";
import handler from "../src/pages/api/service/[...path].ts";
function request(path, method = "GET", headers = {}, body = "") {
  const req = Readable.from(body ? [Buffer.from(body)] : []);
  Object.assign(req, {
    query: { path: path.split("/") },
    method,
    headers: { host: "localhost:5173", ...headers },
  });
  return req;
}
class ResponseMock extends EventEmitter {
  headers = {};
  parts = [];
  headersSent = false;
  writableEnded = false;
  status(code) {
    this.statusCode = code;
    return this;
  }
  setHeader(key, value) {
    this.headers[key] = value;
  }
  json(data) {
    this.data = data;
    this.end();
    return this;
  }
  write(value) {
    this.headersSent = true;
    this.parts.push(Buffer.from(value));
    return true;
  }
  end() {
    this.writableEnded = true;
  }
}
test("proxy rejects paths outside the API allowlist", async () => {
  for (const path of [
    "v1/../../secrets",
    "admin/keys",
    "v1/workspaces/ops/unknown",
  ]) {
    const res = new ResponseMock();
    await handler(request(path), res);
    assert.equal(res.statusCode, 404);
  }
});
test("proxy rejects cross-origin or malformed-origin writes", async () => {
  for (const headers of [
    { origin: "https://untrusted.example" },
    { origin: "null" },
    { "sec-fetch-site": "cross-site" },
  ]) {
    const res = new ResponseMock();
    await handler(request("v1/sample", "POST", headers), res);
    assert.equal(res.statusCode, 403);
  }
});
test("proxy rejects oversized declared requests", async () => {
  const res = new ResponseMock();
  await handler(
    request("v1/sample", "POST", {
      "content-length": String(13 * 1024 * 1024),
    }),
    res,
  );
  assert.equal(res.statusCode, 413);
});
test("proxy injects server credentials and preserves streamed events", async () => {
  const previous = globalThis.fetch,
    key = process.env.LOCALGPT_API_KEY,
    url = process.env.TOOLS_URL;
  process.env.LOCALGPT_API_KEY = "fixture-server-secret";
  process.env.TOOLS_URL = "http://internal.test:8000";
  try {
    globalThis.fetch = async (url, options) => {
      assert.equal(url, "http://internal.test:8000/v1/chat");
      assert.equal(
        options.headers.Authorization,
        "Bearer fixture-server-secret",
      );
      assert.equal(options.redirect, "error");
      assert.equal(options.duplex, "half");
      const body = await new Response(options.body).text();
      assert.equal(body, '{"question":"test"}');
      return new Response('data: {"type":"done","run":{}}\n\n', {
        headers: { "content-type": "text/event-stream" },
      });
    };
    const res = new ResponseMock();
    await handler(
      request(
        "v1/chat",
        "POST",
        { origin: "http://localhost:5173", "content-type": "application/json" },
        '{"question":"test"}',
      ),
      res,
    );
    assert.equal(res.statusCode, 200);
    assert.equal(res.headers["Content-Type"], "text/event-stream");
    assert.equal(res.headers["Cache-Control"], "no-store");
    assert.match(Buffer.concat(res.parts).toString(), /"done"/);
    assert.doesNotMatch(JSON.stringify(res), /fixture-server-secret/);
  } finally {
    globalThis.fetch = previous;
    if (key === undefined) delete process.env.LOCALGPT_API_KEY;
    else process.env.LOCALGPT_API_KEY = key;
    if (url === undefined) delete process.env.TOOLS_URL;
    else process.env.TOOLS_URL = url;
  }
});
test("proxy reports unavailable API without upstream details", async () => {
  const previous = globalThis.fetch;
  try {
    globalThis.fetch = async () => {
      throw new Error("secret connection details");
    };
    const res = new ResponseMock();
    await handler(request("health"), res);
    assert.equal(res.statusCode, 502);
    assert.doesNotMatch(JSON.stringify(res.data), /secret connection details/);
  } finally {
    globalThis.fetch = previous;
  }
});
test("browser disconnect aborts the upstream request", async () => {
  const previous = globalThis.fetch;
  const res = new ResponseMock();
  let seen;
  try {
    globalThis.fetch = async (url, options) => {
      seen = options.signal;
      queueMicrotask(() => res.emit("close"));
      return new Promise((resolve, reject) =>
        options.signal.addEventListener("abort", () =>
          reject(new Error("aborted")),
        ),
      );
    };
    await handler(request("v1/runtime"), res);
    assert.ok(seen.aborted);
  } finally {
    globalThis.fetch = previous;
  }
});

test("proxy permits a saved conversation thread but rejects nested arbitrary paths", async () => {
  const previous = globalThis.fetch;
  try {
    globalThis.fetch = async (url) => {
      assert.ok(url.endsWith("/v1/workspaces/operations/runs/run-123/thread"));
      return Response.json({ runs: [{ id: "run-123" }] });
    };
    const res = new ResponseMock();
    await handler(request("v1/workspaces/operations/runs/run-123/thread"), res);
    assert.equal(res.statusCode, 200);
    assert.match(Buffer.concat(res.parts).toString(), /run-123/);
    const invalid = new ResponseMock();
    await handler(
      request("v1/workspaces/operations/runs/run-123/thread/secrets"),
      invalid,
    );
    assert.equal(invalid.statusCode, 404);
  } finally {
    globalThis.fetch = previous;
  }
});

test("hub proxy exposes only bounded setup, run, review and download routes", async () => {
  const previous = globalThis.fetch;
  try {
    globalThis.fetch = async () => Response.json({ ok: true });
    for (const path of [
      "v1/hub/state",
      "v1/hub/profiles/p/test",
      "v1/hub/agents/a/runs",
      "v1/hub/runs/r/review",
      "v1/hub/runs/r/document",
    ]) {
      const res = new ResponseMock();
      await handler(request(path), res);
      assert.equal(res.statusCode, 200, path);
    }
    for (const path of [
      "v1/hub/shell",
      "v1/hub/files/etc/passwd",
      "v1/hub/profiles/p/secret",
      "v1/hub/runs/r/document/extra",
    ]) {
      const res = new ResponseMock();
      await handler(request(path), res);
      assert.equal(res.statusCode, 404, path);
    }
  } finally {
    globalThis.fetch = previous;
  }
});

import type { NextApiRequest, NextApiResponse } from "next";
import { Readable } from "node:stream";
import { once } from "node:events";
export const config = { api: { bodyParser: false, responseLimit: false } };
const allowed =
  /^(health|v1\/(runtime|sample|search|chat|workspaces(?:\/[a-zA-Z0-9_-]+(?:\/(?:evaluate|runs(?:\/[a-zA-Z0-9_-]+(?:\/thread)?)?|documents(?:\/[a-zA-Z0-9_-]+(?:\/reindex)?)?))?)?))$/;
export default async function handler(
  req: NextApiRequest,
  res: NextApiResponse,
) {
  const path = Array.isArray(req.query.path) ? req.query.path.join("/") : "";
  const hub =
    /^v1\/hub\/(state|connections(?:\/[a-zA-Z0-9_-]+(?:\/test)?)?|profiles(?:\/[a-zA-Z0-9_-]+(?:\/test)?)?|agents(?:\/[a-zA-Z0-9_-]+(?:\/runs)?)?|runs\/[a-zA-Z0-9_-]+(?:\/(review|approve|document))?)$/;
  if (
    !(allowed.test(path) || hub.test(path)) ||
    !["GET", "POST", "DELETE", "PATCH"].includes(req.method || "")
  ) {
    res.status(404).json({ error: "Endpoint not found." });
    return;
  }
  if (req.method !== "GET") {
    const origin = req.headers.origin;
    let foreignOrigin = false;
    try {
      foreignOrigin = Boolean(
        origin && new URL(origin).host !== req.headers.host,
      );
    } catch {
      foreignOrigin = true;
    }
    if (req.headers["sec-fetch-site"] === "cross-site" || foreignOrigin) {
      res.status(403).json({ error: "Cross-origin writes are not allowed." });
      return;
    }
  }
  if (Number(req.headers["content-length"] || 0) > 12 * 1024 * 1024) {
    res.status(413).json({ error: "Request exceeds the 12 MB limit." });
    return;
  }
  const abort = new AbortController();
  const timer = setTimeout(() => abort.abort(), 210000);
  const disconnect = () => {
    if (!res.writableEnded) abort.abort();
  };
  req.on("aborted", disconnect);
  res.on("close", disconnect);
  try {
    const headers: Record<string, string> = {};
    if (req.headers["content-type"])
      headers["Content-Type"] = req.headers["content-type"];
    if (process.env.LOCALGPT_API_KEY)
      headers.Authorization = "Bearer " + process.env.LOCALGPT_API_KEY;
    const options: RequestInit & { duplex?: "half" } = {
      method: req.method,
      headers,
      signal: abort.signal,
      redirect: "error",
    };
    if (req.method !== "GET") {
      options.body = Readable.toWeb(req) as ReadableStream<Uint8Array>;
      options.duplex = "half";
    }
    const upstream = await fetch(
      (process.env.TOOLS_URL || "http://127.0.0.1:8000").replace(/\/$/, "") +
        "/" +
        path,
      options,
    );
    res.status(upstream.status);
    res.setHeader(
      "Content-Type",
      upstream.headers.get("content-type") || "application/json",
    );
    res.setHeader("Cache-Control", "no-store");
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("X-Accel-Buffering", "no");
    if (upstream.body) {
      const reader = upstream.body.getReader();
      try {
        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          if (!res.write(value))
            await once(res, "drain", { signal: abort.signal });
        }
      } finally {
        await reader.cancel().catch(() => {});
        reader.releaseLock();
      }
    }
    res.end();
  } catch {
    if (!res.headersSent)
      res.status(502).json({
        error:
          "LocalGPT API is unavailable or timed out. Check the API service and TOOLS_URL.",
      });
    else if (!res.writableEnded) res.end();
  } finally {
    clearTimeout(timer);
    req.off("aborted", disconnect);
    res.off("close", disconnect);
  }
}

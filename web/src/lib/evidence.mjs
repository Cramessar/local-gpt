// Deterministic demo retrieval and portable exports. This module never calls an AI model.
const stop = new Set(
  "a an and are as at be been by can could did do does for from has have how i if in into is it its me my of on or our should that the their there these this to us use was we were what when where which who why will with would you your please tell about after current production".split(
    " ",
  ),
);
export const terms = (text) =>
  (text.toLowerCase().match(/[\p{L}\p{N}_]+/gu) || []).filter(
    (t) => t.length > 1 && !stop.has(t),
  );
export function chunks(document) {
  const text = document.text || "",
    items = [];
  let start = 0;
  while (start < text.length) {
    let end = Math.min(start + 1300, text.length);
    if (end < text.length) {
      const cut = Math.max(
        text.lastIndexOf("\n", end),
        text.lastIndexOf(" ", end),
      );
      if (cut > start + 650) end = cut;
    }
    const part = text.slice(start, end).trim();
    if (part)
      items.push({
        id: document.id + ":" + items.length,
        document_id: document.id,
        title: document.title,
        filename: document.filename,
        kind: document.kind,
        updated_at: document.updated_at,
        text: part,
        ordinal: items.length,
        page: null,
        start,
        end,
      });
    if (end === text.length) break;
    start = Math.max(start + 1, end - 160);
  }
  return items;
}
export function retrieve(documents, question, k = 6, selected = []) {
  const rows = documents
      .filter(
        (d) =>
          d.status === "current" &&
          (!selected.length || selected.includes(d.id)),
      )
      .flatMap(chunks),
    query = [...new Set(terms(question))],
    tokens = rows.map((r) => terms(r.title + " " + r.text)),
    avg = tokens.reduce((n, t) => n + t.length, 0) / Math.max(1, tokens.length),
    df = Object.fromEntries(
      query.map((t) => [t, tokens.filter((ts) => ts.includes(t)).length]),
    );
  return rows
    .map((row, i) => {
      let score = 0;
      const matched = [];
      for (const term of query) {
        const f = tokens[i].filter((t) => t === term).length;
        if (f) {
          matched.push(term);
          const idf = Math.log(
            1 + (rows.length - df[term] + 0.5) / (df[term] + 0.5),
          );
          score +=
            (idf * f * 2.2) /
            (f + 1.2 * (0.25 + (0.75 * tokens[i].length) / Math.max(1, avg)));
        }
      }
      return { ...row, lexical_score: score, matched_terms: matched };
    })
    .filter(
      (r) =>
        r.lexical_score > 0 &&
        r.matched_terms.length >= Math.min(2, query.length),
    )
    .sort(
      (a, b) => b.lexical_score - a.lexical_score || a.id.localeCompare(b.id),
    )
    .slice(0, k)
    .map((s, i) => ({ ...s, citation: "S" + (i + 1) }));
}
export function citationStatus(answer, sources) {
  const ids = [
      ...new Set([...answer.matchAll(/\[S(\d+)\]/g)].map((x) => "S" + x[1])),
    ],
    known = new Set(sources.map((s, i) => s.citation || "S" + (i + 1))),
    unknown = ids.filter((i) => !known.has(i));
  return {
    status: unknown.length ? "unresolved" : ids.length ? "resolved" : "missing",
    cited: ids.filter((i) => known.has(i)),
    unknown,
    meaning:
      "Citation IDs resolve to passages; this does not verify every claim.",
  };
}
export function exportRun(run) {
  return [
    "# " + run.question,
    "",
    `LocalGPT · ${run.created_at}`,
    `Mode: ${run.provider === "demo" ? "Interactive sample / no model inference" : run.provider + " / " + run.model}`,
    `Status: ${run.status}`,
    "",
    run.answer || "",
    run.error ? "\nError: " + run.error : "",
    "## Source evidence",
    "",
    ...run.sources.map(
      (s, i) =>
        `### [${s.citation || "S" + (i + 1)}] ${s.title}\n${s.filename}${s.page ? " · page " + s.page : ""} · ${s.id}\n\n${s.text}\n`,
    ),
    "## Review notes",
    "",
    "Source references identify retrieved passages, not a factual accuracy guarantee. Superseded sources were excluded.",
  ].join("\n");
}
export async function readEvents(response, onEvent, signal) {
  if (!response.ok) {
    const data = await response.json().catch(() => ({}));
    throw new Error(
      typeof data.detail === "string"
        ? data.detail
        : typeof data.error === "string"
          ? data.error
          : `Request failed (${response.status}).`,
    );
  }
  if (!response.body)
    throw new Error("The server did not provide a response stream.");
  const reader = response.body.getReader(),
    decoder = new TextDecoder();
  let pending = "",
    finished = false;
  try {
    while (true) {
      if (signal?.aborted) throw new DOMException("Stopped", "AbortError");
      const { value, done } = await reader.read();
      pending += decoder.decode(value, { stream: !done });
      const frames = pending.split(/\r?\n\r?\n/);
      pending = frames.pop() || "";
      for (const frame of frames) {
        const line = frame
          .split(/\r?\n/)
          .filter((l) => l.startsWith("data:"))
          .map((l) => l.slice(5).trimStart())
          .join("\n");
        if (!line) continue;
        let event;
        try {
          event = JSON.parse(line);
        } catch {
          throw new Error("The server sent an invalid stream event.");
        }
        if (event.type === "done") finished = true;
        onEvent(event);
      }
      if (done) break;
    }
    if (!finished && !signal?.aborted)
      throw new Error(
        "The stream ended early. The partial answer is incomplete.",
      );
  } finally {
    reader.releaseLock();
  }
}

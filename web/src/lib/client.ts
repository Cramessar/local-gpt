import sample from "../../public/data/demo.json";
import { chunks, retrieve, citationStatus, readEvents } from "./evidence.mjs";
import type {
  Workspace,
  DocumentRecord,
  Run,
  Runtime,
  Check,
  Evaluation,
  Source,
} from "./types";
export const DEMO = process.env.NEXT_PUBLIC_DEMO === "1";
const KEY = "localgpt-evidence-v2";
type State = {
  version: 2;
  workspaces: Workspace[];
  documents: DocumentRecord[];
  runs: Run[];
};
let memory: State | undefined;
function state(): State {
  if (memory) return memory;
  try {
    const saved = JSON.parse(localStorage.getItem(KEY) || "null");
    if (
      saved?.version === 2 &&
      Array.isArray(saved.workspaces) &&
      Array.isArray(saved.documents) &&
      Array.isArray(saved.runs)
    ) {
      memory = saved;
      return saved;
    }
  } catch {}
  memory = {
    version: 2,
    workspaces: structuredClone(sample.workspaces),
    documents: structuredClone(sample.documents) as DocumentRecord[],
    runs: [],
  };
  return memory;
}
function persist() {
  try {
    localStorage.setItem(KEY, JSON.stringify(state()));
  } catch {
    throw new Error(
      "Browser storage is full or unavailable. Export your investigation before leaving this page.",
    );
  }
}
async function request(path: string, options: RequestInit = {}) {
  const response = await fetch("/api/service/" + path, {
    ...options,
    headers: {
      ...(options.body && typeof options.body === "string"
        ? { "Content-Type": "application/json" }
        : {}),
      ...options.headers,
    },
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok)
    throw new Error(
      typeof data.detail === "string"
        ? data.detail
        : typeof data.error === "string"
          ? data.error
          : `Request failed (${response.status}).`,
    );
  return data;
}
export async function workspaces(): Promise<Workspace[]> {
  return DEMO
    ? state().workspaces
    : (await request("v1/workspaces")).workspaces;
}
export async function documents(workspace: string): Promise<DocumentRecord[]> {
  return DEMO
    ? state()
        .documents.filter((d) => d.workspace_id === workspace)
        .map((d) => ({ ...d, chunks: chunks(d).length }))
    : (await request(`v1/workspaces/${workspace}/documents`)).documents;
}
export async function getDocument(
  workspace: string,
  id: string,
): Promise<DocumentRecord> {
  if (!DEMO) return request(`v1/workspaces/${workspace}/documents/${id}`);
  const doc = state().documents.find(
    (d) => d.id === id && d.workspace_id === workspace,
  );
  if (!doc) throw new Error("Document not found.");
  return { ...doc, passages: chunks(doc) };
}
export async function createWorkspace(name: string) {
  if (!DEMO)
    return request("v1/workspaces", {
      method: "POST",
      body: JSON.stringify({ name }),
    });
  const workspace = {
    id: crypto.randomUUID(),
    name,
    description: "Your private research space.",
    color: "violet",
  };
  state().workspaces.push(workspace);
  persist();
  return workspace;
}
export async function seed() {
  if (!DEMO) return request("v1/sample", { method: "POST" });
  const existing = new Set(state().documents.map((d) => d.id));
  for (const doc of sample.documents)
    if (!existing.has(doc.id))
      state().documents.push(structuredClone(doc) as DocumentRecord);
  for (const workspace of sample.workspaces)
    if (!state().workspaces.some((w) => w.id === workspace.id))
      state().workspaces.push(structuredClone(workspace));
  persist();
}
export async function upload(workspace: string, file: File) {
  if (!DEMO) {
    const data = new FormData();
    data.append("file", file);
    return request(`v1/workspaces/${workspace}/documents`, {
      method: "POST",
      body: data,
    });
  }
  if (!/\.(txt|md|csv|json|log)$/i.test(file.name))
    throw new Error(
      "This browser demo accepts text, Markdown, CSV, JSON and log files. PDF and DOCX extraction is available in the local app.",
    );
  if (file.size > 2 * 1024 * 1024)
    throw new Error(
      "Demo files must be 2 MB or smaller. The local app supports up to 10 MB.",
    );
  const text = await file.text();
  if (!text.trim()) throw new Error("This file has no readable text.");
  if (
    state().documents.some(
      (d) => d.workspace_id === workspace && d.text === text,
    )
  )
    return { duplicate: true, warnings: [] };
  state().documents.push({
    id: crypto.randomUUID(),
    workspace_id: workspace,
    title: file.name,
    filename: file.name,
    kind: "Document",
    status: "current",
    updated_at: new Date().toISOString(),
    text,
    bytes: file.size,
  });
  persist();
  return { duplicate: false, warnings: [] };
}
export async function changeStatus(
  workspace: string,
  id: string,
  status: "current" | "superseded",
) {
  if (!DEMO)
    return request(`v1/workspaces/${workspace}/documents/${id}`, {
      method: "PATCH",
      body: JSON.stringify({ status }),
    });
  const doc = state().documents.find(
    (d) => d.id === id && d.workspace_id === workspace,
  );
  if (doc) doc.status = status;
  persist();
}
export async function removeDocument(workspace: string, id: string) {
  if (!DEMO)
    return request(`v1/workspaces/${workspace}/documents/${id}`, {
      method: "DELETE",
    });
  state().documents = state().documents.filter(
    (d) => d.id !== id || d.workspace_id !== workspace,
  );
  persist();
}
export async function reindex(workspace: string, id: string) {
  if (DEMO)
    throw new Error(
      "Semantic indexing needs an embedding model in the local app.",
    );
  return request(`v1/workspaces/${workspace}/documents/${id}/reindex`, {
    method: "POST",
  });
}
export async function runs(workspace: string): Promise<Run[]> {
  return DEMO
    ? state()
        .runs.filter((r) => r.workspace_id === workspace)
        .slice()
        .reverse()
    : (await request(`v1/workspaces/${workspace}/runs`)).runs;
}
export async function runtime(): Promise<Runtime> {
  return DEMO
    ? {
        providers: [
          {
            id: "demo",
            name: "Interactive demo",
            status: "sample",
            models: [{ id: "Sample response" }],
          },
        ],
        retrieval: "lexical",
        embedding_model: null,
        scope:
          "Sample responses and browser retrieval. No AI model or GPU is running in this preview.",
      }
    : request("v1/runtime");
}
export const suggested = (workspace: string) =>
  sample.questions.filter((q) => q.workspace_id === workspace);
export async function evaluate(
  workspace: string,
  cases: Check[],
): Promise<Evaluation> {
  if (!DEMO)
    return request(`v1/workspaces/${workspace}/evaluate`, {
      method: "POST",
      body: JSON.stringify({ cases }),
    });
  const docs = await documents(workspace);
  const results = cases.map((c) => {
    const started = performance.now(),
      sources = retrieve(docs, c.question),
      found = [
        ...new Set(sources.map((s: Source) => s.document_id)),
      ] as string[];
    return {
      ...c,
      found,
      passed: c.expected.length
        ? c.expected.every((id) => found.includes(id))
        : found.length === 0,
      retrieval_ms: Math.round(performance.now() - started),
    };
  });
  return {
    cases: results,
    passed: results.filter((r) => r.passed).length,
    total: results.length,
    scope:
      "Retrieval checks only. These results do not measure model accuracy or generation quality.",
    method: "browser lexical search",
  };
}
export async function generate(
  input: {
    workspace_id: string;
    question: string;
    model: string;
    provider: string;
    mode: string;
    format: string;
    document_ids: string[];
    parent_run_id?: string | null;
  },
  onEvent: (event: any) => void,
  signal: AbortSignal,
) {
  if (!DEMO) {
    const response = await fetch("/api/service/v1/chat", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(input),
      signal,
    });
    return readEvents(response, onEvent, signal);
  }
  const ancestors = input.parent_run_id
    ? await thread(input.workspace_id, input.parent_run_id)
    : [];
  if (ancestors.length >= 50)
    throw new Error("Conversation reached 50 turns. Start a new chat.");
  if (
    ancestors.length &&
    !["complete", "no_evidence"].includes(ancestors.at(-1)!.status)
  )
    throw new Error("Retry the incomplete answer before continuing.");
  const retrievalQuery =
    ancestors.length &&
    /\b(it|that|this|those|them|they|its|instead|what about|summarize)\b/i.test(
      input.question,
    )
      ? [
          input.question.slice(0, 4900),
          ...ancestors.slice(-3).map((item) => item.question.slice(0, 1000)),
        ].join("\n")
      : input.question;
  const started = performance.now(),
    docs = await documents(input.workspace_id);
  let sources = (
    input.mode === "evidence"
      ? retrieve(docs, retrievalQuery, 6, input.document_ids)
      : []
  ) as Source[];
  const example = sample.questions.find(
    (q) =>
      q.workspace_id === input.workspace_id &&
      q.question.toLowerCase() === input.question.trim().toLowerCase(),
  );
  // A scripted response is shown only when every source it cites was actually retrieved.
  const scripted =
    example?.answer &&
    example.expected.every((id) => sources.some((s) => s.document_id === id));
  if (scripted) {
    const first = example!.expected.map((id) =>
      sources.find((s) => s.document_id === id)!,
    );
    sources = [...first, ...sources.filter((s) => !first.includes(s))];
  }
  sources = sources.map((s, i) => ({ ...s, citation: "S" + (i + 1) }));
  const answer =
    input.mode === "general"
      ? "General chat needs a running model. Open Runtime for local setup instructions. This preview never fabricates a model response."
      : !sources.length
        ? "I could not find enough matching evidence in the selected documents. Add a relevant source or narrow the question."
        : scripted
          ? (example as { formats?: Record<string, string> })?.formats?.[
              input.format
            ] || example!.answer!
          : "## Retrieved evidence\n\n" +
            sources
              .slice(0, 3)
              .map(
                (s) =>
                  "**" +
                  s.title +
                  "**\n\n> " +
                  s.text.replaceAll("\n", "\n> ") +
                  " [" +
                  s.citation +
                  "]",
              )
              .join("\n\n") +
            "\n\nThis is an extractive preview. Connect a local model to synthesize findings and follow-up checks.";
  const run: Run = {
    id: crypto.randomUUID(),
    ...input,
    created_at: new Date().toISOString(),
    conversation_title: ancestors[0]?.question || input.question,
    context_turns: Math.min(ancestors.length, 6),
    retrieval_query: retrievalQuery,
    provider: "demo",
    model: scripted ? "Sample response" : "Extractive preview",
    sources,
    answer: "",
    warnings: [],
    status: "complete",
    method: input.mode === "general" ? "disabled" : "lexical",
    retrieval_ms: Math.round(performance.now() - started),
  };
  onEvent({ type: "evidence", ...run });
  onEvent({ type: "stage", stage: "sample_playback" });
  try {
    for (let i = 0; i < answer.length; i += 90) {
      if (signal.aborted) throw new DOMException("Stopped", "AbortError");
      const text = answer.slice(i, i + 90);
      run.answer += text;
      onEvent({ type: "delta", text });
      await new Promise((r) => setTimeout(r, 18));
    }
  } catch (error) {
    run.status = "cancelled";
    run.error = "Sample playback stopped.";
    state().runs.push(run);
    persist();
    throw error;
  }
  run.status =
    !sources.length && input.mode === "evidence" ? "no_evidence" : "complete";
  run.citations = citationStatus(run.answer, sources);
  state().runs.push(run);
  persist();
  onEvent({ type: "done", run });
}

export async function thread(workspace: string, id: string): Promise<Run[]> {
  if (!DEMO)
    return (await request(`v1/workspaces/${workspace}/runs/${id}/thread`)).runs;
  const result: Run[] = [],
    seen = new Set<string>();
  while (id) {
    if (seen.has(id) || result.length >= 50)
      throw new Error("Conversation exceeds the 50-turn limit.");
    seen.add(id);
    const item = state().runs.find(
      (r) => r.workspace_id === workspace && r.id === id,
    );
    if (!item) throw new Error("Conversation not found in this workspace.");
    result.push(item);
    id = item.parent_run_id || "";
  }
  return result.reverse();
}

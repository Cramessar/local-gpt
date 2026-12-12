import { DEMO } from "../client";
import type {
  Agent,
  AgentInput,
  Connection,
  HubState,
  OrderLine,
  Profile,
  Recipe,
  Run,
} from "./types";
import { calculateDemoOrders, demoOrderMarkdown, recipes } from "./logic.mjs";
export { DEMO };
const KEY = "automation-station-v1";
const date = "2026-12-11";
const now = () => new Date().toISOString();
let memory: HubState | undefined;
const schedule = {
  kind: "daily" as const,
  minutes: 30,
  time: "17:00",
  timezone: "America/New_York",
};
function seed(): HubState {
  const stamp = now();
  const agents: Agent[] = [
    {
      id: "keeper",
      name: "OneDrive keeper",
      workspace_id: "personal",
      recipe: "archive",
      instructions: recipes.archive.task,
      source_id: "onedrive",
      destination_id: "nas",
      profile_id: "",
      cloud_allowed: false,
      enabled: true,
      schedule: { ...schedule, kind: "interval", minutes: 30 },
      revision: 1,
      created_at: stamp,
      next_run: null,
    },
    {
      id: "orders",
      name: "The daily order desk",
      workspace_id: "studio",
      recipe: "orders",
      instructions: recipes.orders.task,
      source_id: "orders-in",
      destination_id: "reports",
      profile_id: "claude",
      cloud_allowed: true,
      enabled: true,
      schedule,
      revision: 1,
      created_at: stamp,
      next_run: null,
    },
    {
      id: "brief",
      name: "Weekly studio brief",
      workspace_id: "studio",
      recipe: "briefing",
      instructions:
        "Read the studio planning notes. Summarize commitments, open questions and decisions for the week. Cite the source filenames.",
      source_id: "notes",
      destination_id: "reports",
      profile_id: "local",
      cloud_allowed: false,
      enabled: false,
      schedule: { ...schedule, kind: "manual" },
      revision: 1,
      created_at: stamp,
      next_run: null,
    },
  ];
  const result: HubState = {
    agents,
    workspaces: [
      {
        id: "personal",
        name: "Personal files",
        description: "A quieter home for your important files.",
        color: "mint",
      },
      {
        id: "studio",
        name: "Studio",
        description: "Orders, project notes, and the work between.",
        color: "violet",
      },
    ],
    connections: [
      {
        id: "onedrive",
        name: "OneDrive · Documents",
        root_id: "synced",
        folder: "Documents",
        kind: "folder",
      },
      {
        id: "nas",
        name: "NAS · Archive",
        root_id: "nas",
        folder: "Archive",
        kind: "archive",
      },
      {
        id: "orders-in",
        name: "Customer orders",
        root_id: "synced",
        folder: "Studio/Orders",
        kind: "folder",
      },
      {
        id: "reports",
        name: "Studio reports",
        root_id: "nas",
        folder: "Reports",
        kind: "archive",
      },
      {
        id: "notes",
        name: "Studio notes",
        root_id: "synced",
        folder: "Studio/Notes",
        kind: "folder",
      },
    ],
    profiles: [
      {
        id: "claude",
        name: "Claude · Documents",
        provider: "anthropic",
        model: "Choose your Claude model locally",
        has_key: false,
      },
      {
        id: "openai",
        name: "OpenAI · General",
        provider: "openai",
        model: "Choose your OpenAI model locally",
        has_key: false,
      },
      {
        id: "local",
        name: "Ollama · Local",
        provider: "ollama",
        model: "Choose an installed local model",
        has_key: false,
      },
    ],
    roots: [
      { id: "synced", name: "Synced files (sample)", writable: false },
      { id: "nas", name: "NAS (sample)", writable: true },
    ],
    runs: [],
    mode: "demo",
    scheduler:
      "Schedules are demonstrated here. The local server runs jobs while your browser is closed.",
    limits: "Local app: 500 files, 10 MB per file, 100 MB per run. No OCR.",
  };
  memory = result;
  const run = makeRun(agents[1], date);
  complete(run);
  result.runs.push(run);
  return result;
}
function state() {
  if (memory) return memory;
  try {
    const saved = JSON.parse(localStorage.getItem(KEY) || "null");
    if (saved?.version === 1 && Array.isArray(saved.data?.agents)) {
      memory = saved.data;
      return memory!;
    }
  } catch {}
  return seed();
}
function save() {
  try {
    localStorage.setItem(KEY, JSON.stringify({ version: 1, data: state() }));
  } catch {
    throw new Error(
      "Browser storage is full or unavailable. Export reports before leaving.",
    );
  }
}
async function request(path: string, method = "GET", body?: unknown) {
  const response = await fetch("/api/service/v1/" + path, {
    method,
    headers: body !== undefined ? { "Content-Type": "application/json" } : {},
    ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok)
    throw new Error(
      typeof data.detail === "string"
        ? data.detail
        : data.error || "Check the required fields and try again.",
    );
  return data;
}
function makeRun(agent: Agent, reportDate: string): Run {
  const s = state();
  return {
    id: crypto.randomUUID(),
    agent_id: agent.id,
    agent_name: agent.name,
    workspace_id: agent.workspace_id,
    recipe: agent.recipe,
    status: "running",
    created_at: now(),
    trigger: "manual",
    report_date: reportDate,
    sample: true,
    steps: [],
    markdown: "",
    result: {},
    config: {
      agent: structuredClone(agent),
      profile: s.profiles.find((p) => p.id === agent.profile_id),
      source: s.connections.find((c) => c.id === agent.source_id),
      destination: s.connections.find((c) => c.id === agent.destination_id),
    },
  };
}
function complete(run: Run) {
  run.steps = [
    {
      title: "Sample workspace opened",
      detail:
        "Using fictional files; no computer or cloud folder was accessed.",
      at: now(),
    },
  ];
  if (run.recipe === "archive") {
    run.result = {
      scanned: 24,
      copied: 3,
      retained: ["Planning/early-concept.docx"],
      versions: 29,
    };
    run.markdown =
      "# Folder Keeper · sample run\n\n24 sample files checked. 3 example content versions preserved. 29 versions in the sample archive.\n\n## Retained after removal\n\nPlanning/early-concept.docx\n\nThis is a workflow demonstration. No files were copied or removed. In the local app, sources are never deleted and archived versions are hash-verified. Files removed before the first successful copy cannot be recovered.";
    run.steps.push({
      title: "Archive flow demonstrated",
      detail:
        "Shows verified copies and retained versions. No NAS was contacted.",
      at: now(),
    });
    run.status = "succeeded";
  } else if (run.recipe === "orders") {
    const validated: OrderLine[] = [
      {
        order_id: "CS-1042",
        line_id: "1",
        date: run.report_date,
        customer: "Nora Bennett",
        item: "NFC guest keys",
        quantity: "12",
        unit_price: "32.50",
        currency: "USD",
        source: "shop-orders.csv",
      },
      {
        order_id: "CS-1043",
        line_id: "1",
        date: run.report_date,
        customer: "Studio North",
        item: "Metal business cards",
        quantity: "8",
        unit_price: "22.00",
        currency: "USD",
        source: "wholesale-orders.xlsx",
      },
    ];
    const candidates: OrderLine[] = [
      {
        id: "candidate-1",
        order_id: "CS-1044",
        line_id: "1",
        date: run.report_date,
        customer: "Maya Chen",
        item: "NFC cards",
        quantity: "6",
        unit_price: "18.75",
        currency: "USD",
        source: "maya-order.pdf",
        evidence:
          "Order CS-1044 · Line 1 · Maya Chen · 6 NFC cards at USD 18.75 each",
        evidence_found: true,
        review: "pending",
      },
    ];
    run.result = {
      ...calculateDemoOrders(validated),
      validated,
      candidates,
      duplicates: 0,
      issues: [],
    };
    run.markdown = demoOrderMarkdown(run.result, run.report_date);
    run.steps.push({
      title: "Line totals calculated",
      detail:
        "CSV and spreadsheet sample rows use exact arithmetic. One sample PDF line awaits your review.",
      at: now(),
    });
    run.status = "needs_review";
  } else {
    run.result = {
      sources: [{ name: "studio-plan.md" }, { name: "customer-notes.docx" }],
    };
    run.markdown =
      "# Studio briefing · sample draft\n\n## Decisions\n\nKeep the first collection focused on NFC guest keys and business cards. [studio-plan.md]\n\n## Next steps\n\nConfirm packaging quantities before the next order. The customer notes ask for a proof of the engraved name before production. [customer-notes.docx]\n\n## Open question\n\nThe notes do not confirm a delivery date. Verify it before making a commitment.\n\nThis is a fixed sample report, not an AI response to your instructions. Connect a model in the local app to generate your own briefings.";
    run.steps.push({
      title: "Sample briefing prepared",
      detail:
        "A fixed example with source references; no inference request was made.",
      at: now(),
    });
    run.status = "needs_review";
  }
  run.steps.push({
    title: "Report ready",
    detail:
      run.status === "needs_review"
        ? "Review the draft before approving it."
        : "Sample run saved to this browser.",
    at: now(),
  });
  run.finished_at = now();
}
export async function getState(): Promise<HubState> {
  return DEMO ? structuredClone(state()) : request("hub/state");
}
export async function createWorkspace(name: string) {
  if (!DEMO) return request("workspaces", "POST", { name });
  const value = {
    id: crypto.randomUUID(),
    name,
    description: "Your agents and their work, together.",
  };
  state().workspaces.push(value);
  save();
  return value;
}
export async function saveAgent(body: AgentInput, id?: string) {
  if (!DEMO)
    return request(
      "hub/agents" + (id ? "/" + id : ""),
      id ? "PATCH" : "POST",
      body,
    );
  if (
    !body.name.trim() ||
    !body.instructions.trim() ||
    !body.workspace_id ||
    !body.source_id
  )
    throw new Error("Add a name, task, workspace and source folder.");
  if (body.recipe === "archive" && !body.destination_id)
    throw new Error("Choose an archive destination.");
  if (body.recipe === "briefing" && !body.profile_id)
    throw new Error("Choose a model for this briefing.");
  const profile = state().profiles.find((p) => p.id === body.profile_id);
  if (profile && profile.provider !== "ollama" && !body.cloud_allowed)
    throw new Error(
      "Confirm that this agent may share source text with its cloud model.",
    );
  const previous = state().agents.find((a) => a.id === id);
  const agent = {
    ...body,
    id: id || crypto.randomUUID(),
    created_at: previous?.created_at || now(),
    revision: (previous?.revision || 0) + 1,
    next_run: null,
  };
  state().agents = [...state().agents.filter((a) => a.id !== agent.id), agent];
  save();
  return agent;
}
export async function remove(
  kind: "agents" | "connections" | "profiles",
  id: string,
) {
  if (!DEMO) return request("hub/" + kind + "/" + id, "DELETE");
  if (
    kind !== "agents" &&
    state().agents.some(
      (a) =>
        a.profile_id === id || a.source_id === id || a.destination_id === id,
    )
  )
    throw new Error("Update agents using this resource before removing it.");
  if (kind === "agents")
    state().agents = state().agents.filter((a) => a.id !== id);
  if (kind === "connections")
    state().connections = state().connections.filter((a) => a.id !== id);
  if (kind === "profiles")
    state().profiles = state().profiles.filter((a) => a.id !== id);
  save();
}
export async function saveConnection(value: Omit<Connection, "id">) {
  if (!DEMO) return request("hub/connections", "POST", value);
  if (
    !value.name.trim() ||
    !value.root_id ||
    value.folder.split("/").includes("..") ||
    value.folder.startsWith("/")
  )
    throw new Error(
      "Give the connection a name and a relative folder within its root.",
    );
  const connection = { ...value, id: crypto.randomUUID() };
  state().connections.push(connection);
  save();
  return connection;
}
export async function saveProfile(
  value: Omit<Profile, "id" | "has_key"> & { api_key: string },
  id?: string,
) {
  if (!DEMO)
    return request(
      "hub/profiles" + (id ? "/" + id : ""),
      id ? "PATCH" : "POST",
      value,
    );
  if (!value.name.trim() || !value.model.trim())
    throw new Error("Add a profile name and model ID.");
  const { api_key: ignored, ...safe } = value;
  void ignored;
  const profile = { ...safe, id: id || crypto.randomUUID(), has_key: false };
  state().profiles = [
    ...state().profiles.filter((p) => p.id !== profile.id),
    profile,
  ];
  save();
  return profile;
}
export async function testConnection(
  kind: "connections" | "profiles",
  id: string,
) {
  if (!DEMO) return request(`hub/${kind}/${id}/test`, "POST");
  return {
    ok: true,
    note: "Demo configuration only. No connection or model was tested; run this check in your local app.",
  };
}
export async function runAgent(id: string, reportDate = ""): Promise<Run> {
  if (!DEMO)
    return request(`hub/agents/${id}/runs`, "POST", {
      report_date: reportDate,
    });
  const agent = state().agents.find((a) => a.id === id);
  if (!agent) throw new Error("Agent not found.");
  const run = makeRun(agent, reportDate || date);
  state().runs.unshift(run);
  complete(run);
  save();
  return structuredClone(run);
}
export async function reviewRun(id: string, lines: OrderLine[]) {
  const fields = [
    "id",
    "include",
    "order_id",
    "line_id",
    "date",
    "customer",
    "item",
    "quantity",
    "unit_price",
    "currency",
  ];
  const edits = lines.map((l) =>
    Object.fromEntries(
      fields.map((f) => [
        f,
        f === "include" ? l.include !== false : l[f as keyof OrderLine] || "",
      ]),
    ),
  );
  if (!DEMO) return request(`hub/runs/${id}/review`, "POST", { lines: edits });
  const run = state().runs.find((r) => r.id === id)!;
  if (run.status !== "needs_review")
    throw new Error("This report is already published.");
  const candidates = (run.result.candidates || []).map((c) => {
    const edit = edits.find((e) => e.id === c.id);
    if (!edit) return c;
    if (edit.include && edit.date !== run.report_date)
      throw new Error(
        "Use the report date for included lines; exclude orders for a different date.",
      );
    return {
      ...c,
      ...edit,
      review: edit.include ? "confirmed" : "excluded",
    } as OrderLine;
  });
  const result = calculateDemoOrders([
    ...(run.result.validated || []),
    ...candidates.filter((c) => c.review === "confirmed"),
  ]);
  run.result = { ...run.result, ...result, candidates };
  run.markdown = demoOrderMarkdown(run.result, run.report_date);
  save();
  return structuredClone(run);
}
export async function approveRun(id: string) {
  if (!DEMO) return request(`hub/runs/${id}/approve`, "POST");
  const run = state().runs.find((r) => r.id === id)!;
  if (run.result.candidates?.some((c) => c.review === "pending"))
    throw new Error("Confirm or exclude all extracted lines first.");
  run.status = "succeeded";
  run.steps.push({
    title: "Sample report approved",
    detail:
      "Approval recorded in this browser. No files were written to a NAS.",
    at: now(),
  });
  save();
  return structuredClone(run);
}
export function download(run: Run, docx = false) {
  if (docx && !DEMO) {
    const a = document.createElement("a");
    a.href = `/api/service/v1/hub/runs/${run.id}/document`;
    a.download = `station-report-${run.report_date}.docx`;
    a.click();
    return;
  }
  const url = URL.createObjectURL(
    new Blob([run.markdown], { type: "text/markdown;charset=utf-8" }),
  );
  const a = document.createElement("a");
  a.href = url;
  a.download = `station-report-${run.report_date}.md`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
export function defaultAgent(recipe: Recipe, data: HubState): AgentInput {
  return {
    name: recipes[recipe].name,
    instructions: recipes[recipe].task,
    recipe,
    workspace_id: data.workspaces[0]?.id || "",
    source_id: data.connections.find((c) => c.kind === "folder")?.id || "",
    destination_id:
      data.connections.find((c) => c.kind === "archive")?.id || "",
    profile_id: recipe === "archive" ? "" : data.profiles[0]?.id || "",
    cloud_allowed: false,
    enabled: false,
    schedule: { ...schedule, kind: "manual" },
  };
}

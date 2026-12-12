export type Recipe = "archive" | "orders" | "briefing";
export type Schedule = {
  kind: "manual" | "interval" | "daily";
  minutes: number;
  time: string;
  timezone: string;
};
export type AgentInput = {
  name: string;
  workspace_id: string;
  recipe: Recipe;
  instructions: string;
  source_id: string;
  destination_id: string;
  profile_id: string;
  cloud_allowed: boolean;
  enabled: boolean;
  schedule: Schedule;
};
export type Agent = AgentInput & {
  id: string;
  revision: number;
  next_run: string | null;
  created_at: string;
  updated_at?: string;
};
export type Connection = {
  id: string;
  name: string;
  kind: "folder" | "archive";
  root_id: string;
  folder: string;
};
export type Profile = {
  id: string;
  name: string;
  provider: "anthropic" | "openai" | "ollama";
  model: string;
  workspace_header?: string;
  has_key: boolean;
};
export type Workspace = {
  id: string;
  name: string;
  description?: string;
  color?: string;
};
export type OrderLine = {
  id?: string;
  order_id: string;
  line_id: string;
  date: string;
  customer: string;
  item: string;
  quantity: string;
  unit_price: string;
  currency: string;
  line_total?: string;
  source: string;
  evidence?: string;
  evidence_found?: boolean;
  review?: string;
  include?: boolean;
};
export type Run = {
  id: string;
  agent_id: string;
  agent_name: string;
  workspace_id: string;
  recipe: Recipe;
  status: string;
  created_at: string;
  finished_at?: string;
  report_date: string;
  trigger: string;
  steps: { title: string; detail: string; at: string }[];
  markdown: string;
  error?: string;
  published_file?: string;
  result: {
    lines?: OrderLine[];
    validated?: OrderLine[];
    candidates?: OrderLine[];
    totals?: Record<string, string>;
    orders?: number;
    duplicates?: number;
    issues?: string[];
    conflicts?: string[];
    scanned?: number;
    copied?: number;
    retained?: string[];
    versions?: number;
    [key: string]: unknown;
  };
  config?: {
    agent: Agent;
    profile?: Profile | null;
    source?: Connection;
    destination?: Connection | null;
  };
  sample?: boolean;
};
export type HubState = {
  agents: Agent[];
  workspaces: Workspace[];
  connections: Connection[];
  profiles: Profile[];
  runs: Run[];
  roots: { id: string; name: string; writable: boolean }[];
  mode: string;
  scheduler: string;
  limits: string;
};

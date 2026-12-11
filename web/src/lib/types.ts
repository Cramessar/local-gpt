export type Workspace = {
  id: string;
  name: string;
  description: string;
  color: string;
  documents?: number;
};
export type DocumentRecord = {
  id: string;
  workspace_id: string;
  title: string;
  filename: string;
  kind: string;
  status: "current" | "superseded";
  updated_at: string;
  sample?: boolean;
  text?: string;
  chunks?: number;
  bytes?: number;
  passages?: Source[];
};
export type Source = {
  id: string;
  document_id: string;
  title: string;
  filename: string;
  kind?: string;
  updated_at: string;
  text: string;
  citation?: string;
  ordinal: number;
  page?: number | null;
  lexical_score?: number;
  semantic_similarity?: number;
  matched_terms?: string[];
  truncated?: boolean;
};
export type Run = {
  parent_run_id?: string | null;
  conversation_title?: string;
  context_turns?: number;
  retrieval_query?: string;
  id: string;
  workspace_id: string;
  question: string;
  answer: string;
  status: string;
  created_at: string;
  provider: string;
  model: string;
  mode: string;
  format: string;
  sources: Source[];
  warnings: string[];
  method: string;
  elapsed_ms?: number;
  retrieval_ms?: number;
  first_token_ms?: number;
  usage?: { input_tokens?: number; output_tokens?: number };
  citations?: { status: string; unknown: string[]; meaning: string };
  error?: string | null;
};
export type Runtime = {
  providers: {
    id: string;
    name: string;
    status: string;
    models: {
      id: string;
      bytes?: number;
      family?: string;
      quantization?: string;
    }[];
    message?: string;
    running?: { name: string; size_vram: number; context_length: number }[];
  }[];
  system?: {
    cpu_percent: number;
    memory_percent: number;
    memory_total: number;
    scope: string;
  };
  embedding_model?: string | null;
  retrieval: string;
  scope?: string;
};
export type Check = { question: string; expected: string[] };
export type Evaluation = {
  cases: (Check & {
    found: string[];
    passed: boolean;
    retrieval_ms: number;
    warnings?: string[];
  })[];
  passed: number;
  total: number;
  scope: string;
  method?: string;
};

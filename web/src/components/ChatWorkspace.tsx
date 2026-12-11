import { useEffect, useRef, useState } from "react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import {
  BookOpen,
  CheckCheck,
  ChevronDown,
  Clipboard,
  Download,
  FileText,
  Layers3,
  LoaderCircle,
  MessageSquare,
  Paperclip,
  Pencil,
  RefreshCw,
  Send,
  ShieldCheck,
  SlidersHorizontal,
  Square,
  X,
} from "lucide-react";
import type { DocumentRecord, Run } from "../lib/types";
import { DEMO } from "../lib/client";

type Props = {
  messages: Run[];
  question: string;
  setQuestion: (value: string) => void;
  busy: boolean;
  working: boolean;
  stage: string;
  docs: DocumentRecord[];
  selected: string[];
  setSelected: (ids: string[]) => void;
  format: string;
  setFormat: (v: string) => void;
  mode: string;
  setMode: (v: string) => void;
  model: string;
  provider: string;
  models: { id: string; provider: string }[];
  setModel: (provider: string, model: string) => void;
  examples: { id: string; question: string }[];
  evidenceOpen: boolean;
  setEvidenceOpen: (open: boolean) => void;
  evidenceRun: Run | null;
  citation: string | null;
  onSubmit: () => void;
  onStop: () => void;
  onRetry: (index: number) => void;
  onEdit: (index: number) => void;
  onSource: (run: Run, citation?: string) => void;
  onCopy: (run: Run) => void;
  onExport: (run: Run) => void;
  onFiles: (files: FileList | null) => Promise<void>;
  onKnowledge: () => void;
};
export default function ChatWorkspace(p: Props) {
  const [scope, setScope] = useState(false),
    [options, setOptions] = useState(false),
    [atBottom, setAtBottom] = useState(true);
  const viewport = useRef<HTMLDivElement>(null),
    textarea = useRef<HTMLTextAreaElement>(null),
    upload = useRef<HTMLInputElement>(null),
    pinned = useRef(true);
  const last = p.messages.at(-1),
    current = p.docs.filter((d) => d.status === "current");
  useEffect(() => {
    pinned.current = true;
    setAtBottom(true);
  }, [last?.id]);
  useEffect(() => {
    if (pinned.current && viewport.current)
      viewport.current.scrollTop = viewport.current.scrollHeight;
  }, [last?.answer, p.messages.length]);
  useEffect(() => {
    if (!textarea.current) return;
    textarea.current.style.height = "auto";
    textarea.current.style.height =
      Math.min(textarea.current.scrollHeight, 180) + "px";
  }, [p.question]);
  function jump() {
    pinned.current = true;
    setAtBottom(true);
    viewport.current?.scrollTo({
      top: viewport.current.scrollHeight,
      behavior: "smooth",
    });
  }
  const sourceLabel = (item: Run) => {
    const count = new Set(item.sources.map((source) => source.document_id))
      .size;
    return count ? `${count} source${count === 1 ? "" : "s"}` : "No sources";
  };
  const canContinue =
    !last || ["complete", "no_evidence", "running"].includes(last.status);
  return (
    <div
      className={"chat-workspace " + (p.evidenceOpen ? "with-evidence" : "")}
    >
      <section
        className={"chat-main " + (!p.messages.length ? "no-messages" : "")}
        aria-label="Conversation"
      >
        <div
          className="chat-scroll"
          ref={viewport}
          onScroll={(e) => {
            const element = e.currentTarget;
            const bottom =
              element.scrollHeight - element.scrollTop - element.clientHeight <
              100;
            pinned.current = bottom;
            setAtBottom(bottom);
          }}
        >
          <div className="chat-content">
            {!p.messages.length ? (
              <div className="chat-welcome">
                <span className="welcome-mark">
                  <Layers3 size={30} strokeWidth={1.5} />
                </span>
                <p className="welcome-kicker">YOUR PRIVATE WORKSPACE</p>
                <h1>What are we working through?</h1>
                <p>
                  Ask a question. Follow the evidence.
                  <br />
                  Keep the conversation going.
                </p>
                <div className="welcome-prompts">
                  {p.examples.slice(0, 2).map((example, i) => (
                    <button
                      key={example.id}
                      onClick={() => {
                        p.setQuestion(example.question);
                        p.setFormat(i === 0 ? "triage" : "answer");
                        textarea.current?.focus();
                      }}
                    >
                      <MessageSquare size={16} />
                      <span>
                        {example.id === "rotation"
                          ? "Investigate an API failure"
                          : example.id === "retry"
                            ? "Check a retry policy"
                            : example.question}
                      </span>
                    </button>
                  ))}
                  <button
                    onClick={() => upload.current?.click()}
                    disabled={p.working}
                  >
                    <Paperclip size={16} />
                    <span>Bring a document</span>
                  </button>
                </div>
              </div>
            ) : (
              p.messages.map((item, index) => (
                <article className="chat-turn" key={item.id}>
                  <div className="user-message">
                    <div>
                      <span className="sr-only">You said</span>
                      <p>{item.question}</p>
                    </div>
                    <button
                      className="icon-button edit-message"
                      aria-label={`Edit message ${index + 1}`}
                      title="Edit and branch from here"
                      disabled={p.busy || p.working}
                      onClick={() => {
                        p.onEdit(index);
                        textarea.current?.focus();
                      }}
                    >
                      <Pencil size={15} />
                    </button>
                  </div>
                  <div className="assistant-message">
                    <div className="assistant-identity">
                      <span className="assistant-mark">
                        <Layers3 size={17} />
                      </span>
                      <strong>LocalGPT</strong>
                      <span>
                        {item.provider === "demo"
                          ? item.model === "Sample response"
                            ? "Sample response"
                            : "Source extracts"
                          : item.model}
                      </span>
                    </div>
                    <div className="markdown">
                      <ReactMarkdown
                        remarkPlugins={[remarkGfm]}
                        components={{
                          img: () => null,
                          a: ({ href, children }) =>
                            href?.startsWith("#source-") ? (
                              <button
                                className="citation"
                                onClick={() => p.onSource(item, href.slice(8))}
                              >
                                {children}
                              </button>
                            ) : (
                              <a
                                href={href}
                                target="_blank"
                                rel="noopener noreferrer"
                              >
                                {children}
                              </a>
                            ),
                        }}
                      >
                        {item.answer.replace(
                          /\[S(\d+)\]/g,
                          "[S$1](#source-S$1)",
                        )}
                      </ReactMarkdown>
                      {item.status === "running" && !item.answer && (
                        <div className="thinking">
                          <LoaderCircle size={16} className="spin" />
                          {p.stage}…
                        </div>
                      )}
                    </div>
                    {item.error && (
                      <div className="inline-warning">{item.error}</div>
                    )}
                    {item.warnings?.map((w) => (
                      <div className="inline-warning" key={w}>
                        {w}
                      </div>
                    ))}
                    {item.status !== "running" && (
                      <>
                        <div className="message-actions">
                          <button
                            className="source-summary"
                            onClick={() => p.onSource(item)}
                          >
                            <BookOpen size={14} />
                            {sourceLabel(item)}
                            <ChevronDown size={13} />
                          </button>
                          <button
                            className="icon-button"
                            aria-label={`Copy answer ${index + 1}`}
                            title="Copy with evidence"
                            onClick={() => p.onCopy(item)}
                          >
                            <Clipboard size={15} />
                          </button>
                          <button
                            className="icon-button"
                            aria-label={`Export answer ${index + 1}`}
                            title="Export with evidence"
                            onClick={() => p.onExport(item)}
                          >
                            <Download size={15} />
                          </button>
                          <button
                            className="icon-button"
                            aria-label={`Retry answer ${index + 1}`}
                            title="Retry as a new branch"
                            disabled={p.busy || p.working}
                            onClick={() => p.onRetry(index)}
                          >
                            <RefreshCw size={15} />
                          </button>
                          <span>
                            {item.status === "no_evidence"
                              ? "No matching evidence"
                              : item.status === "cancelled"
                                ? "Stopped · incomplete"
                                : item.status === "error"
                                  ? "Incomplete"
                                  : `${item.context_turns || 0} earlier turns in context`}
                          </span>
                        </div>
                        {item.citations?.status === "unresolved" && (
                          <p className="citation-warning">
                            Some citation IDs do not resolve. Review the source
                            passages before using this answer.
                          </p>
                        )}
                      </>
                    )}
                  </div>
                </article>
              ))
            )}
          </div>
        </div>
        {!atBottom && p.messages.length > 0 && (
          <button className="jump-latest" onClick={jump}>
            Latest message <ChevronDown size={14} />
          </button>
        )}
        <div className="composer-dock">
          {!canContinue && !p.busy && (
            <div className="continuation-note">
              This answer is incomplete. Retry it or edit the message before
              continuing.
            </div>
          )}
          <form
            className="chat-composer"
            onSubmit={(e) => {
              e.preventDefault();
              pinned.current = true;
              p.onSubmit();
            }}
            onDragOver={(e) => e.preventDefault()}
            onDrop={(e) => {
              e.preventDefault();
              if (!p.busy && !p.working) p.onFiles(e.dataTransfer.files);
            }}
          >
            <label htmlFor="chat-question" className="sr-only">
              Message LocalGPT
            </label>
            <textarea
              id="chat-question"
              ref={textarea}
              value={p.question}
              disabled={p.busy || !canContinue}
              rows={2}
              maxLength={8000}
              placeholder={
                p.messages.length
                  ? "Ask a follow-up…"
                  : "Ask anything about your workspace…"
              }
              onChange={(e) => p.setQuestion(e.target.value)}
              onKeyDown={(e) => {
                if (
                  e.key === "Enter" &&
                  !e.shiftKey &&
                  !e.nativeEvent.isComposing
                ) {
                  e.preventDefault();
                  if (!p.busy && p.question.trim()) {
                    pinned.current = true;
                    p.onSubmit();
                  }
                }
              }}
            />
            <div className="chat-composer-tools">
              <div>
                <button
                  type="button"
                  className="icon-button"
                  aria-label="Attach documents"
                  title="Attach documents"
                  disabled={p.busy || p.working}
                  onClick={() => upload.current?.click()}
                >
                  {p.working ? (
                    <LoaderCircle size={18} className="spin" />
                  ) : (
                    <Paperclip size={18} />
                  )}
                </button>
                <button
                  type="button"
                  className={"context-button " + (scope ? "active" : "")}
                  aria-expanded={scope}
                  onClick={() => {
                    setOptions(false);
                    setScope(!scope);
                  }}
                >
                  <Layers3 size={14} />
                  {p.selected.length
                    ? `${p.selected.length} selected`
                    : `${current.length} sources`}
                  <ChevronDown size={12} />
                </button>
                <button
                  type="button"
                  className="icon-button"
                  aria-label="Response preferences"
                  aria-expanded={options}
                  onClick={() => {
                    setScope(false);
                    setOptions(!options);
                  }}
                >
                  <SlidersHorizontal size={17} />
                </button>
              </div>
              <div>
                <label className="model-choice">
                  <span className="sr-only">Model</span>
                  <select
                    aria-label="Model"
                    value={p.provider + "::" + p.model}
                    disabled={DEMO || p.busy}
                    onChange={(e) => {
                      const [provider, ...model] = e.target.value.split("::");
                      p.setModel(provider, model.join("::"));
                    }}
                  >
                    {!p.models.length && (
                      <option value={p.provider + "::" + p.model}>
                        No model connected
                      </option>
                    )}
                    {p.models.map((m) => (
                      <option
                        key={m.provider + "::" + m.id}
                        value={m.provider + "::" + m.id}
                      >
                        {DEMO ? "Demo" : m.id}
                      </option>
                    ))}
                  </select>
                </label>
                {p.busy ? (
                  <button
                    type="button"
                    className="send stop-send"
                    aria-label="Stop response"
                    onClick={p.onStop}
                  >
                    <Square size={15} fill="currentColor" />
                  </button>
                ) : (
                  <button
                    type="submit"
                    className="send"
                    aria-label="Send message"
                    disabled={!p.question.trim() || !canContinue || p.working}
                  >
                    <Send size={18} />
                  </button>
                )}
              </div>
            </div>
            {scope && (
              <div className="scope-panel">
                <div className="scope-heading">
                  <strong>Choose the context</strong>
                  <button
                    type="button"
                    className="inline-link"
                    onClick={p.onKnowledge}
                  >
                    Manage knowledge
                  </button>
                </div>
                <p>
                  Only current documents in this workspace are searched. Leave
                  all unchecked to use all sources.
                </p>
                {current.map((doc) => (
                  <label key={doc.id}>
                    <input
                      type="checkbox"
                      checked={p.selected.includes(doc.id)}
                      disabled={p.busy || p.working}
                      onChange={(e) =>
                        p.setSelected(
                          e.target.checked
                            ? [...p.selected, doc.id]
                            : p.selected.filter((id) => id !== doc.id),
                        )
                      }
                    />
                    {doc.title}
                  </label>
                ))}
                {!current.length && <p>Add a document to get started.</p>}
              </div>
            )}
            {options && (
              <div className="response-options">
                <label>
                  Answer style
                  <select
                    aria-label="Answer style"
                    value={p.format}
                    disabled={p.busy || p.working}
                    onChange={(e) => p.setFormat(e.target.value)}
                  >
                    <option value="answer">Research answer</option>
                    <option value="triage">Troubleshooting brief</option>
                    <option value="decision">Decision memo</option>
                  </select>
                </label>
                <label>
                  Grounding
                  <select
                    aria-label="Answer grounding"
                    value={p.mode}
                    disabled={p.busy || p.working}
                    onChange={(e) => p.setMode(e.target.value)}
                  >
                    <option value="evidence">Workspace evidence</option>
                    <option value="general">General chat · no documents</option>
                  </select>
                </label>
                <p>
                  Follow-ups use up to six earlier turns. Previous answers are
                  context, not verified evidence.
                </p>
              </div>
            )}
          </form>
          <input
            ref={upload}
            className="sr-only"
            type="file"
            multiple
            aria-label="Attach files to workspace"
            accept={
              DEMO
                ? ".txt,.md,.csv,.json,.log"
                : ".pdf,.docx,.txt,.md,.csv,.json,.log"
            }
            onChange={async (e) => {
              const input = e.currentTarget;
              await p.onFiles(input.files);
              input.value = "";
            }}
          />
          <div className="chat-composer-note">
            <ShieldCheck size={12} />
            <span>
              {p.mode === "evidence"
                ? "Grounded in your workspace"
                : "General chat · workspace sources are off"}
            </span>
            <span>Shift + Enter for a new line</span>
          </div>
        </div>
      </section>
      {p.evidenceOpen && (
        <SourceDrawer
          run={p.evidenceRun}
          citation={p.citation}
          onSelect={(citation) =>
            p.evidenceRun && p.onSource(p.evidenceRun, citation)
          }
          onClose={() => p.setEvidenceOpen(false)}
        />
      )}
    </div>
  );
}
function SourceDrawer({
  run,
  citation,
  onSelect,
  onClose,
}: {
  run: Run | null;
  citation: string | null;
  onSelect: (id: string) => void;
  onClose: () => void;
}) {
  const close = useRef<HTMLButtonElement>(null),
    active = run?.sources.find((s) => s.citation === citation);
  useEffect(() => {
    const old = document.activeElement as HTMLElement | null;
    close.current?.focus();
    return () => {
      if (old?.isConnected) old.focus();
    };
  }, []);
  return (
    <aside
      className="source-drawer"
      aria-label="Source evidence"
      onKeyDown={(e) => {
        if (e.key === "Escape") onClose();
        if (e.key === "Tab" && window.matchMedia("(max-width:760px)").matches) {
          const all = Array.from(
            e.currentTarget.querySelectorAll<HTMLElement>("button,a,summary"),
          );
          const first = all[0],
            last = all.at(-1);
          if (e.shiftKey && document.activeElement === first) {
            e.preventDefault();
            last?.focus();
          } else if (!e.shiftKey && document.activeElement === last) {
            e.preventDefault();
            first?.focus();
          }
        }
      }}
    >
      <div className="drawer-header">
        <div>
          <BookOpen size={18} />
          <h2>Sources</h2>
        </div>
        <button
          ref={close}
          className="icon-button"
          aria-label="Close sources"
          onClick={onClose}
        >
          <X size={20} />
        </button>
      </div>
      {run ? (
        <>
          <p className="drawer-question">
            Evidence for <strong>{run.question}</strong>
          </p>
          <div className="drawer-disclosure">
            <CheckCheck size={15} />
            <p>
              These are the passages retrieved for this answer. A citation link
              does not verify a claim.
            </p>
          </div>
          <div className="source-list">
            {run.sources.map((s) => (
              <button
                key={s.id}
                className={
                  "source-card " + (s.citation === citation ? "active" : "")
                }
                onClick={() => onSelect(s.citation!)}
              >
                <span className="source-number">{s.citation}</span>
                <div>
                  <strong>{s.title}</strong>
                  <small>
                    {s.page ? `Page ${s.page}` : `Passage ${s.ordinal + 1}`}
                  </small>
                </div>
              </button>
            ))}
          </div>
          {!run.sources.length && (
            <div className="empty">
              <FileText size={23} />
              <h3>No source passages</h3>
              <p>
                {run.mode === "general"
                  ? "This answer used general chat."
                  : "No matching evidence was retrieved."}
              </p>
            </div>
          )}
          {citation && !active && run.sources.length > 0 && (
            <div className="inline-warning">
              Citation {citation} is not present in this answer’s source list.
            </div>
          )}
          {active && (
            <div className="passage">
              <div className="eyebrow accent">
                {active.citation} · EXACT PASSAGE
              </div>
              <h3>{active.title}</h3>
              <p className="passage-meta">
                {active.filename}
                {active.page ? ` · page ${active.page}` : ""}
              </p>
              <blockquote>{active.text}</blockquote>
              {active.truncated && (
                <p className="footnote">
                  Passage shortened to fit the model context.
                </p>
              )}
            </div>
          )}
          <details className="trace">
            <summary>
              <SlidersHorizontal size={14} />
              Context & run details
              <ChevronDown size={14} />
            </summary>
            <dl>
              <div>
                <dt>Earlier turns</dt>
                <dd>{run.context_turns || 0} of up to 6</dd>
              </div>
              <div>
                <dt>Retrieval</dt>
                <dd>{run.method}</dd>
              </div>
              <div>
                <dt>Search time</dt>
                <dd>{run.retrieval_ms ?? "—"} ms</dd>
              </div>
              {run.provider !== "demo" && (
                <div>
                  <dt>Output tokens</dt>
                  <dd>{run.usage?.output_tokens ?? "Not reported"}</dd>
                </div>
              )}
            </dl>
            {run.retrieval_query && (
              <p>
                <strong>Search query</strong>
                <br />
                {run.retrieval_query}
              </p>
            )}
            <p>
              {run.provider === "demo"
                ? "Sample response or extractive preview; no AI model ran."
                : "Usage appears only when reported by the runtime."}{" "}
              Archived documents are excluded.
            </p>
          </details>
        </>
      ) : (
        <div className="empty">
          <BookOpen size={26} />
          <h3>Evidence stays close.</h3>
          <p>
            Send a message, then open a citation to inspect its exact source
            passage.
          </p>
        </div>
      )}
    </aside>
  );
}

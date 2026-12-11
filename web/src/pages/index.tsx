import Head from "next/head";
import { useEffect, useRef, useState } from "react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import {
  ArrowDownToLine,
  Send,
  Archive,
  BookOpen,
  Check,
  CheckCheck,
  ChevronDown,
  ChevronRight,
  Clipboard,
  FileText,
  FlaskConical,
  FolderPlus,
  Layers3,
  LoaderCircle,
  Menu,
  MessageSquare,
  Plus,
  RefreshCw,
  Search,
  Server,
  Settings2,
  ShieldCheck,
  Square,
  Terminal,
  Trash2,
  Upload,
  X,
  Zap,
} from "lucide-react";
import * as api from "../lib/client";
import { exportRun } from "../lib/evidence.mjs";
import type {
  Workspace,
  DocumentRecord,
  Source,
  Run,
  Runtime,
  Check as RetrievalCheck,
  Evaluation,
} from "../lib/types";

type View = "investigate" | "knowledge" | "quality" | "runtime";
const navigation = [
  { id: "investigate", label: "Investigate", icon: MessageSquare },
  { id: "knowledge", label: "Knowledge", icon: BookOpen },
  { id: "quality", label: "Quality lab", icon: FlaskConical },
  { id: "runtime", label: "Runtime", icon: Server },
] as const;
const errorMessage = (error: unknown) =>
  error instanceof Error
    ? error.message
    : "Something went wrong. Please try again.";
const formatDate = (date: string) =>
  new Date(date.length === 10 ? date + "T00:00:00" : date).toLocaleDateString(
    "en-US",
    {
      month: "short",
      day: "numeric",
      year: "numeric",
    },
  );
function download(name: string, text: string, type = "text/markdown") {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const link = document.createElement("a");
  link.href = url;
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
function Mark() {
  return (
    <span className="brand-mark" aria-hidden="true">
      <Layers3 size={23} strokeWidth={1.7} />
    </span>
  );
}
function Empty({ title, text }: { title: string; text: string }) {
  return (
    <div className="empty">
      <BookOpen size={26} />
      <h3>{title}</h3>
      <p>{text}</p>
    </div>
  );
}

export default function Home() {
  const [view, setView] = useState<View>("investigate"),
    [spaces, setSpaces] = useState<Workspace[]>([]),
    [workspace, setWorkspace] = useState(""),
    [docs, setDocs] = useState<DocumentRecord[]>([]),
    [saved, setSaved] = useState<Run[]>([]),
    [runtime, setRuntime] = useState<Runtime | null>(null);
  const [loading, setLoading] = useState(true),
    [error, setError] = useState(""),
    [notice, setNotice] = useState(""),
    [sidebar, setSidebar] = useState(false),
    [question, setQuestion] = useState(""),
    [format, setFormat] = useState("answer"),
    [mode, setMode] = useState("evidence"),
    [provider, setProvider] = useState(api.DEMO ? "demo" : "ollama"),
    [model, setModel] = useState(api.DEMO ? "Sample response" : ""),
    [selected, setSelected] = useState<string[]>([]),
    [showScope, setShowScope] = useState(false);
  const [run, setRun] = useState<Run | null>(null),
    [busy, setBusy] = useState(false),
    [stage, setStage] = useState(""),
    [activeSource, setActiveSource] = useState<string | null>(null),
    [detail, setDetail] = useState<DocumentRecord | null>(null),
    [newSpace, setNewSpace] = useState(false),
    [spaceName, setSpaceName] = useState(""),
    [docQuery, setDocQuery] = useState(""),
    [working, setWorking] = useState(false),
    [confirmDelete, setConfirmDelete] = useState<DocumentRecord | null>(null),
    [checks, setChecks] = useState<RetrievalCheck[]>([]),
    [checkQuestion, setCheckQuestion] = useState(""),
    [checkDocs, setCheckDocs] = useState<string[]>([]),
    [evaluation, setEvaluation] = useState<Evaluation | null>(null);
  const controller = useRef<AbortController | null>(null),
    uploadRef = useRef<HTMLInputElement>(null),
    questionRef = useRef<HTMLTextAreaElement>(null),
    sourceRef = useRef<HTMLElement>(null),
    generation = useRef(0),
    workspaceChecks = useRef<Record<string, RetrievalCheck[]>>({});
  function updateChecks(next: RetrievalCheck[]) {
    workspaceChecks.current[workspace] = next;
    setChecks(next);
  }
  const space = spaces.find((w) => w.id === workspace),
    currentDocs = docs.filter((d) => d.status === "current"),
    examples = api.suggested(workspace),
    models =
      runtime?.providers.flatMap((p) =>
        p.models.map((m) => ({ ...m, provider: p.id })),
      ) || [],
    filteredDocs = docs.filter((d) =>
      (d.title + " " + d.filename)
        .toLowerCase()
        .includes(docQuery.toLowerCase()),
    );
  async function refresh(id = workspace) {
    if (!id) return;
    const [nextDocs, nextSaved] = await Promise.all([
      api.documents(id),
      api.runs(id),
    ]);
    setDocs(nextDocs);
    setSaved(nextSaved);
  }
  async function loadRuntime() {
    try {
      const next = await api.runtime();
      setRuntime(next);
      const first = next.providers.find((p) => p.models.length);
      if (first) {
        setProvider(first.id);
        setModel(first.models[0].id);
      }
    } catch (e) {
      setError(errorMessage(e));
    }
  }
  useEffect(() => {
    let live = true;
    Promise.all([api.workspaces(), api.runtime()])
      .then(([nextSpaces, nextRuntime]) => {
        if (!live) return;
        setSpaces(nextSpaces);
        setWorkspace(nextSpaces[0]?.id || "");
        setRuntime(nextRuntime);
        const first = nextRuntime.providers.find((p) => p.models.length);
        if (first) {
          setProvider(first.id);
          setModel(first.models[0].id);
        }
      })
      .catch((e) => live && setError(errorMessage(e)))
      .finally(() => live && setLoading(false));
    return () => {
      live = false;
      controller.current?.abort();
    };
  }, []);
  useEffect(() => {
    if (!workspace) return;
    let live = true;
    generation.current++;
    controller.current?.abort();
    setBusy(false);
    setRun(null);
    setQuestion("");
    setSelected([]);
    setActiveSource(null);
    setDetail(null);
    setEvaluation(null);
    setDocs([]);
    setSaved([]);
    setChecks(
      workspaceChecks.current[workspace] ||
        api
          .suggested(workspace)
          .map((q) => ({ question: q.question, expected: q.expected })),
    );
    setCheckDocs([]);
    setLoading(true);
    Promise.all([api.documents(workspace), api.runs(workspace)])
      .then(([d, r]) => {
        if (live) {
          setDocs(d);
          setSaved(r);
        }
      })
      .catch((e) => live && setError(errorMessage(e)))
      .finally(() => live && setLoading(false));
    return () => {
      live = false;
    };
  }, [workspace]);
  useEffect(() => {
    if (!newSpace && !detail && !confirmDelete) return;
    const previous = document.activeElement as HTMLElement | null;
    const dialog = document.querySelector<HTMLElement>(
      '[role="dialog"], [role="alertdialog"]',
    );
    const focusable = () =>
      Array.from(
        dialog?.querySelectorAll<HTMLElement>(
          'button:not([disabled]),input:not([disabled]),select:not([disabled]),a[href],[tabindex="0"]',
        ) || [],
      );
    focusable()[0]?.focus();
    function key(event: KeyboardEvent) {
      if (event.key === "Escape") {
        setNewSpace(false);
        setDetail(null);
        setConfirmDelete(null);
      }
      if (event.key === "Tab") {
        const items = focusable();
        const first = items[0],
          last = items[items.length - 1];
        if (event.shiftKey && document.activeElement === first) {
          event.preventDefault();
          last?.focus();
        } else if (!event.shiftKey && document.activeElement === last) {
          event.preventDefault();
          first?.focus();
        }
      }
    }
    document.addEventListener("keydown", key);
    return () => {
      document.removeEventListener("keydown", key);
      previous?.focus();
    };
  }, [newSpace, detail, confirmDelete]);
  function navigate(next: View) {
    setView(next);
    setSidebar(false);
    setNotice("");
  }
  function newInvestigation() {
    if (busy) return;
    setRun(null);
    setQuestion("");
    setActiveSource(null);
    navigate("investigate");
    setTimeout(() => questionRef.current?.focus(), 0);
  }
  async function action(work: () => Promise<void>) {
    setError("");
    setWorking(true);
    try {
      await work();
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setWorking(false);
    }
  }
  async function start(query = question) {
    if (busy || !query.trim() || !workspace) return;
    if (!api.DEMO && !model) {
      setError(
        "Connect a model in Runtime before generating an answer. You can still upload documents and test retrieval.",
      );
      return;
    }
    const epoch = ++generation.current;
    const control = new AbortController();
    controller.current = control;
    setBusy(true);
    setError("");
    setNotice("");
    setRun(null);
    setActiveSource(null);
    setStage("Retrieving evidence");
    setQuestion(query);
    setView("investigate");
    try {
      await api.generate(
        {
          workspace_id: workspace,
          question: query.trim(),
          provider,
          model,
          mode,
          format,
          document_ids: selected,
        },
        (event) => {
          if (epoch !== generation.current) return;
          if (event.type === "evidence") {
            setRun({ ...event, answer: "", status: "running" });
            setActiveSource(event.sources[0]?.citation || null);
          }
          if (event.type === "stage")
            setStage(
              api.DEMO ? "Playing sample response" : "Generating answer",
            );
          if (event.type === "delta")
            setRun((previous) =>
              previous
                ? { ...previous, answer: previous.answer + event.text }
                : previous,
            );
          if (event.type === "error") setError(event.message);
          if (event.type === "done") {
            setRun(event.run);
            setStage("");
          }
        },
        control.signal,
      );
    } catch (e) {
      if (epoch === generation.current) {
        if (e instanceof Error && e.name === "AbortError") {
          setRun((previous) =>
            previous
              ? {
                  ...previous,
                  status: "cancelled",
                  error: "Stopped before completion.",
                }
              : previous,
          );
          setNotice("Stopped. The partial answer is marked incomplete.");
        } else {
          setError(errorMessage(e));
          setRun((previous) =>
            previous
              ? { ...previous, status: "error", error: errorMessage(e) }
              : previous,
          );
        }
      }
    } finally {
      if (epoch === generation.current) {
        setBusy(false);
        setStage("");
        try {
          setSaved(await api.runs(workspace));
        } catch {}
      }
    }
  }
  function chooseSource(citation: string) {
    setActiveSource(citation);
    if (window.innerWidth < 1100)
      sourceRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  }
  async function uploadFiles(files: FileList | null) {
    if (!files?.length) return;
    await action(async () => {
      const notes = [];
      for (const file of Array.from(files)) {
        const result = await api.upload(workspace, file);
        notes.push(
          result.duplicate
            ? `${file.name} is already indexed.`
            : `${file.name} added.`,
        );
        if (result.warnings?.length) notes.push(...result.warnings);
      }
      await refresh();
      setNotice(notes.join(" "));
    });
    if (uploadRef.current) uploadRef.current.value = "";
  }
  async function showDocument(document: DocumentRecord) {
    await action(async () =>
      setDetail(await api.getDocument(workspace, document.id)),
    );
  }
  function titleOf(id: string) {
    return docs.find((d) => d.id === id)?.title || id;
  }
  const active = run?.sources.find((s) => s.citation === activeSource),
    sampleRun = run?.provider === "demo";
  return (
    <>
      <Head>
        <title>LocalGPT · Evidence workspace</title>
        <meta
          name="description"
          content="A private research and troubleshooting workspace. Ask across documents, inspect source evidence, and test retrieval."
        />
        <meta name="viewport" content="width=device-width, initial-scale=1" />
        <meta name="theme-color" content="#0c111b" />
        <link
          rel="icon"
          href="data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 40 40'%3E%3Crect width='40' height='40' rx='10' fill='%230c111b'/%3E%3Cpath d='M10 15l10-6 10 6-10 6zM10 21l10 6 10-6M10 27l10 6 10-6' fill='none' stroke='%2364e1e8' stroke-width='2'/%3E%3C/svg%3E"
        />
      </Head>
      <a className="skip-link" href="#main">
        Skip to workspace
      </a>
      <div className="shell">
        {sidebar && (
          <button
            className="scrim"
            aria-label="Close navigation"
            onClick={() => setSidebar(false)}
          />
        )}
        <aside
          className={"sidebar " + (sidebar ? "open" : "")}
          onKeyDown={(e) => {
            if (e.key === "Escape") setSidebar(false);
          }}
        >
          <button className="brand" onClick={() => navigate("investigate")}>
            <Mark />
            <span>
              LocalGPT<small>THE EVIDENCE WORKSPACE</small>
            </span>
          </button>
          <div className="workspace-picker">
            <span className="eyebrow">WORKSPACE</span>
            <div className="select-wrap">
              <span className="workspace-dot" />
              <select
                aria-label="Workspace"
                value={workspace}
                disabled={busy || working}
                onChange={(e) => setWorkspace(e.target.value)}
              >
                {!spaces.length && <option value="">Create a workspace</option>}
                {spaces.map((w) => (
                  <option key={w.id} value={w.id}>
                    {w.name}
                  </option>
                ))}
              </select>
              <ChevronDown size={15} />
            </div>
          </div>
          <button
            className="new-investigation"
            disabled={busy || !workspace}
            onClick={newInvestigation}
          >
            <Plus size={17} />
            New investigation
          </button>
          <nav aria-label="Main navigation">
            {navigation.map((item) => (
              <button
                key={item.id}
                className={"nav-item " + (view === item.id ? "selected" : "")}
                aria-current={view === item.id ? "page" : undefined}
                onClick={() => navigate(item.id)}
              >
                <item.icon size={18} />
                {item.label}
                {item.id === "knowledge" && (
                  <span className="count">{docs.length}</span>
                )}
                {item.id === "quality" && (
                  <span className="nav-tag">CHECKS</span>
                )}
              </button>
            ))}
          </nav>
          <div className="saved-heading">
            <span className="eyebrow">RECENT INVESTIGATIONS</span>
            <span>{saved.length}</span>
          </div>
          <div className="saved-list">
            {saved.slice(0, 7).map((item) => (
              <button
                key={item.id}
                disabled={busy}
                title={item.question}
                className={run?.id === item.id ? "active" : ""}
                onClick={() => {
                  setRun(item);
                  setQuestion(item.question);
                  setActiveSource(item.sources[0]?.citation || null);
                  navigate("investigate");
                }}
              >
                <MessageSquare size={14} />
                <span>{item.question}</span>
              </button>
            ))}
            {!saved.length && <p>Your investigations will be saved here.</p>}
          </div>
          <div className="sidebar-bottom">
            <div className="private-note">
              <ShieldCheck size={17} />
              <div>
                {api.DEMO
                  ? "Browser-only sample data"
                  : "Your workspace. Your runtime."}
                <small>
                  {api.DEMO
                    ? "No model requests in this preview"
                    : "Local storage · explicit providers"}
                </small>
              </div>
            </div>
            <button className="subtle" onClick={() => setNewSpace(true)}>
              <FolderPlus size={16} />
              Create workspace
            </button>
            <a
              href="https://github.com/Cramessar/local-gpt"
              target="_blank"
              rel="noreferrer"
            >
              Built by Chris Ramessar
            </a>
          </div>
        </aside>
        <div className="main-shell">
          <header className="topbar">
            <div className="breadcrumb">
              <button
                className="icon-button mobile-menu"
                aria-label="Open navigation"
                aria-expanded={sidebar}
                onClick={() => setSidebar(true)}
              >
                <Menu size={20} />
              </button>
              <span className="muted">Workspace</span>
              <ChevronRight size={14} />
              <strong>{space?.name || "LocalGPT"}</strong>
            </div>
            <div className="top-status">
              <span className="status-dot" />
              {api.DEMO ? "Interactive preview" : "Local workspace"}
              <span className="version">v2.0</span>
            </div>
          </header>
          {api.DEMO && (
            <div className="demo-banner">
              <FlaskConical size={15} />
              <span>
                <strong>Demo mode.</strong> Fictional documents, real retrieval.
                Sample answers are labeled. No AI model is connected.
              </span>
              <button onClick={() => navigate("runtime")}>Run locally</button>
            </div>
          )}
          <main id="main">
            {error && (
              <div className="alert error" role="alert">
                <span>{error}</span>
                <button aria-label="Dismiss error" onClick={() => setError("")}>
                  <X size={16} />
                </button>
              </div>
            )}
            {notice && (
              <div className="alert notice" role="status">
                <span>{notice}</span>
                <button
                  aria-label="Dismiss message"
                  onClick={() => setNotice("")}
                >
                  <X size={16} />
                </button>
              </div>
            )}
            {loading ? (
              <div className="loading">
                <LoaderCircle className="spin" />
                <span>Opening your workspace…</span>
              </div>
            ) : !workspace ? (
              <div className="onboarding">
                <div className="eyebrow accent">WELCOME TO LOCALGPT</div>
                <h1>
                  Make your knowledge
                  <br />
                  work together.
                </h1>
                <p>
                  Create a workspace for your documents, or explore a fictional
                  API incident to see how evidence becomes an investigation.
                </p>
                <div className="button-row">
                  <button className="primary" onClick={() => setNewSpace(true)}>
                    <Plus size={16} />
                    Create workspace
                  </button>
                  <button
                    className="secondary"
                    disabled={working}
                    onClick={() =>
                      action(async () => {
                        await api.seed();
                        const list = await api.workspaces();
                        setSpaces(list);
                        setWorkspace(list[0]?.id || "");
                      })
                    }
                  >
                    Load sample investigation
                  </button>
                </div>
              </div>
            ) : (
              <>
                {view === "investigate" && (
                  <div className="investigation-layout">
                    <section className="investigation-main">
                      {!run ? (
                        <>
                          <div className="intro">
                            <div className="eyebrow accent">
                              <span />
                              PRIVATE RESEARCH, WITH A PAPER TRAIL
                            </div>
                            <h1>
                              Find the answer.
                              <br />
                              <span>Keep the evidence.</span>
                            </h1>
                            <p>
                              Bring your runbooks, documents, and open
                              questions.
                              <br className="desktop-break" /> Turn scattered
                              knowledge into a finding you can explain.
                            </p>
                          </div>
                          <div className="workspace-summary">
                            <div className="mini-icon">
                              <BookOpen size={19} />
                            </div>
                            <div>
                              <strong>
                                {currentDocs.length} sources ready
                              </strong>
                              <span>
                                {docs.length - currentDocs.length} archived ·
                                scoped to this workspace
                              </span>
                            </div>
                            <button
                              onClick={() => navigate("knowledge")}
                              aria-label="Manage workspace sources"
                            >
                              <BookOpen size={18} />
                            </button>
                          </div>
                        </>
                      ) : (
                        <div className="run-heading">
                          <div className="eyebrow accent">
                            {run.status === "running"
                              ? "INVESTIGATION IN PROGRESS"
                              : "SAVED INVESTIGATION"}
                          </div>
                          <h1>{run.question}</h1>
                          <div className="run-meta">
                            <span
                              className={
                                "pill " +
                                (run.status === "complete" ? "good" : "")
                              }
                            >
                              {run.status === "running"
                                ? stage
                                : run.status.replaceAll("_", " ")}
                            </span>
                            <span>
                              {sampleRun
                                ? "Sample · no model inference"
                                : run.model}
                            </span>
                            <span>{run.sources.length} passages</span>
                          </div>
                        </div>
                      )}
                      {run && (
                        <article className="answer-card">
                          <div className="answer-toolbar">
                            <span>
                              <Mark />
                              {sampleRun
                                ? run.model === "Sample response"
                                  ? "Sample investigation"
                                  : "Extractive preview"
                                : "LocalGPT findings"}
                            </span>
                            <div>
                              <button
                                className="icon-button"
                                title="Copy investigation"
                                aria-label="Copy investigation"
                                onClick={() =>
                                  action(async () => {
                                    await navigator.clipboard.writeText(
                                      exportRun(run),
                                    );
                                    setNotice(
                                      "Investigation copied with source evidence.",
                                    );
                                  })
                                }
                              >
                                <Clipboard size={16} />
                              </button>
                              <button
                                className="icon-button"
                                aria-label="Export investigation as Markdown"
                                title="Export Markdown"
                                onClick={() =>
                                  download(
                                    "localgpt-investigation.md",
                                    exportRun(run),
                                  )
                                }
                              >
                                <ArrowDownToLine size={17} />
                              </button>
                            </div>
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
                                      onClick={() =>
                                        chooseSource(href.slice(8))
                                      }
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
                              {run.answer.replace(
                                /\[S(\d+)\]/g,
                                "[S$1](#source-S$1)",
                              )}
                            </ReactMarkdown>
                            {busy && !run.answer && (
                              <div className="thinking">
                                <LoaderCircle size={16} className="spin" />
                                {stage}…
                              </div>
                            )}
                          </div>
                          {run.error && (
                            <div className="inline-warning">{run.error}</div>
                          )}
                          {run.warnings?.map((w) => (
                            <div className="inline-warning" key={w}>
                              {w}
                            </div>
                          ))}
                          {!busy && run.citations && run.sources.length > 0 && (
                            <div className="answer-foot">
                              <CheckCheck size={15} />
                              <span>
                                {run.citations.status === "resolved"
                                  ? "Citation links resolve to retrieved passages."
                                  : run.citations.status === "unresolved"
                                    ? "Some citation links do not resolve. Review before using."
                                    : "No source citations were included. Review the evidence manually."}{" "}
                                <span className="muted">
                                  Claim accuracy still needs review.
                                </span>
                              </span>
                            </div>
                          )}
                        </article>
                      )}
                      <form
                        className="composer"
                        onSubmit={(e) => {
                          e.preventDefault();
                          start();
                        }}
                      >
                        <label className="sr-only" htmlFor="question">
                          Ask a question about this workspace
                        </label>
                        <textarea
                          ref={questionRef}
                          id="question"
                          value={question}
                          disabled={busy}
                          onChange={(e) => setQuestion(e.target.value)}
                          placeholder="What would you like to investigate?"
                          rows={run ? 2 : 3}
                          maxLength={8000}
                          onKeyDown={(e) => {
                            if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) {
                              e.preventDefault();
                              start();
                            }
                          }}
                        />
                        <div className="composer-controls">
                          <div className="composer-options">
                            <button
                              type="button"
                              className={showScope ? "active" : ""}
                              onClick={() => setShowScope(!showScope)}
                            >
                              <Layers3 size={14} />
                              {selected.length
                                ? `${selected.length} sources`
                                : "All sources"}
                              <ChevronDown size={12} />
                            </button>
                            <label>
                              <span className="sr-only">Answer format</span>
                              <select
                                value={format}
                                onChange={(e) => setFormat(e.target.value)}
                                disabled={busy}
                              >
                                <option value="answer">Research answer</option>
                                <option value="triage">
                                  Troubleshooting brief
                                </option>
                                <option value="decision">Decision memo</option>
                              </select>
                            </label>
                          </div>
                          {busy ? (
                            <button
                              type="button"
                              className="stop"
                              onClick={() => controller.current?.abort()}
                            >
                              <Square size={13} fill="currentColor" />
                              Stop
                            </button>
                          ) : (
                            <button
                              className="send"
                              type="submit"
                              disabled={!question.trim()}
                              aria-label="Start investigation"
                            >
                              <Send size={18} />
                            </button>
                          )}
                        </div>
                        {showScope && (
                          <div className="scope-panel">
                            <p>
                              Select sources to narrow retrieval. Leave all
                              unchecked to search every current document.
                            </p>
                            {currentDocs.map((d) => (
                              <label key={d.id}>
                                <input
                                  type="checkbox"
                                  checked={selected.includes(d.id)}
                                  disabled={busy}
                                  onChange={(e) =>
                                    setSelected(
                                      e.target.checked
                                        ? [...selected, d.id]
                                        : selected.filter((id) => id !== d.id),
                                    )
                                  }
                                />
                                {d.title}
                              </label>
                            ))}
                          </div>
                        )}
                      </form>
                      <div className="composer-footer">
                        <label>
                          <ShieldCheck size={13} />
                          <select
                            aria-label="Answer grounding"
                            value={mode}
                            disabled={busy}
                            onChange={(e) => setMode(e.target.value)}
                          >
                            <option value="evidence">Evidence only</option>
                            <option value="general">
                              General chat · no documents
                            </option>
                          </select>
                        </label>
                        <label>
                          <span className="sr-only">Model</span>
                          <select
                            aria-label="Model"
                            value={provider + "::" + model}
                            disabled={api.DEMO || busy}
                            onChange={(e) => {
                              const [p, ...rest] = e.target.value.split("::");
                              setProvider(p);
                              setModel(rest.join("::"));
                            }}
                          >
                            {!models.length && (
                              <option value={provider + "::" + model}>
                                No model connected
                              </option>
                            )}
                            {models.map((m) => (
                              <option
                                key={m.provider + "::" + m.id}
                                value={m.provider + "::" + m.id}
                              >
                                {m.id}
                              </option>
                            ))}
                          </select>
                        </label>
                      </div>
                      {!run && (
                        <div className="starters">
                          <div className="section-label">
                            A GOOD PLACE TO START{" "}
                            <span>Try an investigation</span>
                          </div>
                          <div className="starter-grid">
                            {examples.slice(0, 2).map((q, i) => (
                              <button
                                key={q.id}
                                onClick={() => {
                                  setFormat(i === 0 ? "triage" : "answer");
                                  setQuestion(q.question);
                                  questionRef.current?.focus();
                                }}
                              >
                                <div
                                  className={
                                    "starter-icon " + (i ? "violet" : "")
                                  }
                                >
                                  {i ? (
                                    <BookOpen size={17} />
                                  ) : (
                                    <Terminal size={17} />
                                  )}
                                </div>
                                <span className="starter-title">
                                  {q.id === "rotation"
                                    ? "Trace an API failure"
                                    : q.id === "retry"
                                      ? "Check a retry policy"
                                      : "Explore the evidence"}
                                </span>
                                <p>{q.question}</p>
                              </button>
                            ))}
                          </div>
                          {!examples.length && (
                            <p className="muted">
                              Add a runbook or a document in Knowledge, then ask
                              a specific question about it.
                            </p>
                          )}
                        </div>
                      )}
                      {run && !busy && (
                        <div className="follow-up">
                          <span>Keep investigating</span>
                          <button
                            onClick={() => {
                              setQuestion(
                                "What evidence is missing to confirm the cause of this accounts API failure?",
                              );
                              questionRef.current?.focus();
                            }}
                          >
                            What evidence is missing?
                          </button>
                          <button onClick={() => navigate("quality")}>
                            Test retrieval <FlaskConical size={14} />
                          </button>
                        </div>
                      )}
                    </section>
                    <aside
                      className="evidence-panel"
                      ref={sourceRef}
                      aria-label="Source evidence"
                    >
                      <div className="panel-title">
                        <div>
                          <Layers3 size={17} />
                          <strong>Evidence</strong>
                        </div>
                        <span className="count">
                          {run ? run.sources.length : currentDocs.length}
                        </span>
                      </div>
                      <p className="panel-description">
                        {run
                          ? "The actual passages retrieved for this investigation."
                          : "Your answers are only as useful as the sources behind them."}
                      </p>
                      {run ? (
                        <>
                          <div className="source-list">
                            {run.sources.map((source, i) => (
                              <button
                                key={source.id}
                                className={
                                  "source-card " +
                                  (activeSource === source.citation
                                    ? "active"
                                    : "")
                                }
                                onClick={() =>
                                  setActiveSource(source.citation || null)
                                }
                              >
                                <span className="source-number">
                                  {source.citation || "S" + (i + 1)}
                                </span>
                                <div>
                                  <strong>{source.title}</strong>
                                  <small>
                                    {source.page
                                      ? `Page ${source.page}`
                                      : `Passage ${source.ordinal + 1}`}{" "}
                                    · {source.kind || "Document"}
                                  </small>
                                </div>
                                <ChevronRight size={14} />
                              </button>
                            ))}
                          </div>
                          {!run.sources.length && (
                            <Empty
                              title="No source evidence"
                              text={
                                run.mode === "general"
                                  ? "General chat does not use workspace documents."
                                  : "No matching passages were retrieved. Add or select a relevant source."
                              }
                            />
                          )}{" "}
                          {active && (
                            <div className="passage">
                              <div className="eyebrow accent">
                                {active.citation} · SOURCE PASSAGE
                              </div>
                              <h3>{active.title}</h3>
                              <div className="passage-meta">
                                {active.filename}
                                {active.page ? ` · page ${active.page}` : ""}
                                <br />
                                Updated {formatDate(active.updated_at)}
                              </div>
                              <blockquote>{active.text}</blockquote>
                              {active.truncated && (
                                <span className="inline-warning">
                                  Passage shortened to fit the context limit.
                                </span>
                              )}
                              <div className="passage-meta">
                                {active.semantic_similarity !== undefined
                                  ? `Similarity: ${active.semantic_similarity.toFixed(3)} · not confidence`
                                  : `${active.matched_terms?.length || 0} query terms matched · not confidence`}
                              </div>
                            </div>
                          )}
                          <details className="trace">
                            <summary>
                              <Settings2 size={15} />
                              Retrieval & run details
                              <ChevronDown size={14} />
                            </summary>
                            <dl>
                              <div>
                                <dt>Retrieval</dt>
                                <dd>{run.method}</dd>
                              </div>
                              <div>
                                <dt>Retrieved</dt>
                                <dd>{run.sources.length} passages</dd>
                              </div>
                              <div>
                                <dt>Search time</dt>
                                <dd>{run.retrieval_ms ?? "—"} ms</dd>
                              </div>
                              {!sampleRun && (
                                <>
                                  <div>
                                    <dt>First token</dt>
                                    <dd>
                                      {run.first_token_ms === undefined
                                        ? "—"
                                        : `${run.first_token_ms} ms`}
                                    </dd>
                                  </div>
                                  <div>
                                    <dt>Output tokens</dt>
                                    <dd>
                                      {run.usage?.output_tokens ??
                                        "Not reported"}
                                    </dd>
                                  </div>
                                </>
                              )}
                            </dl>
                            <p>
                              {sampleRun
                                ? "Sample playback; no model speed or accuracy is measured."
                                : "Provider usage is shown only when reported."}{" "}
                              Archived documents are excluded.
                            </p>
                          </details>
                        </>
                      ) : (
                        <>
                          <div className="source-list">
                            {currentDocs.slice(0, 4).map((d) => (
                              <button
                                key={d.id}
                                className="library-source"
                                onClick={() => showDocument(d)}
                              >
                                <span className="file-icon">
                                  <FileText size={17} />
                                </span>
                                <div>
                                  <strong>{d.title}</strong>
                                  <small>
                                    {d.kind} ·{" "}
                                    {d.sample ? "Sample" : "Uploaded"}
                                  </small>
                                </div>
                                <ChevronRight size={14} />
                              </button>
                            ))}
                          </div>
                          <button
                            className="text-link"
                            onClick={() => navigate("knowledge")}
                          >
                            View all knowledge
                          </button>
                          <div className="evidence-principles">
                            <span className="principle-icon">
                              <ShieldCheck size={23} />
                            </span>
                            <h3>A little less guesswork.</h3>
                            <p>
                              Follow a citation to its source. See what is
                              missing. Decide what to trust.
                            </p>
                            <div>
                              <Check size={14} />
                              Workspace-scoped retrieval
                            </div>
                            <div>
                              <Check size={14} />
                              Inspectable source passages
                            </div>
                            <div>
                              <Check size={14} />
                              Explicit gaps and errors
                            </div>
                          </div>
                          <div className="quiet-note">
                            <span className="status-dot" />
                            Built for private, local inference.
                            <br />
                            <span>
                              Hosted preview uses synthetic sample data.
                            </span>
                          </div>
                        </>
                      )}
                    </aside>
                  </div>
                )}
                {view === "knowledge" && (
                  <section className="page-section">
                    <div className="page-heading">
                      <div>
                        <div className="eyebrow accent">
                          THE CONTEXT BEHIND YOUR ANSWERS
                        </div>
                        <h1>Knowledge</h1>
                        <p>
                          Keep the useful sources close. Retire the ones that no
                          longer apply.
                        </p>
                      </div>
                      <button
                        className="primary"
                        disabled={working}
                        onClick={() => uploadRef.current?.click()}
                      >
                        <Upload size={16} />
                        Add documents
                      </button>
                    </div>
                    <input
                      className="sr-only"
                      ref={uploadRef}
                      type="file"
                      multiple
                      accept={
                        api.DEMO
                          ? ".txt,.md,.csv,.json,.log"
                          : ".pdf,.docx,.txt,.md,.csv,.json,.log"
                      }
                      onChange={(e) => uploadFiles(e.target.files)}
                    />
                    <div className="knowledge-stats">
                      <div>
                        <span>ACTIVE KNOWLEDGE</span>
                        <strong>
                          {currentDocs.length}
                          <small>documents</small>
                        </strong>
                      </div>
                      <div>
                        <span>RETRIEVABLE PASSAGES</span>
                        <strong>
                          {currentDocs.reduce((n, d) => n + (d.chunks || 0), 0)}
                          <small>in this workspace</small>
                        </strong>
                      </div>
                      <div>
                        <span>ARCHIVED SOURCES</span>
                        <strong>
                          {docs.length - currentDocs.length}
                          <small>excluded from retrieval</small>
                        </strong>
                      </div>
                    </div>
                    <div
                      className="dropzone"
                      onDragOver={(e) => e.preventDefault()}
                      onDrop={(e) => {
                        e.preventDefault();
                        if (!working) uploadFiles(e.dataTransfer.files);
                      }}
                    >
                      <Upload size={22} />
                      <div>
                        <strong>
                          Drop documents here, or{" "}
                          <button
                            className="inline-link"
                            disabled={working}
                            onClick={() => uploadRef.current?.click()}
                          >
                            browse files
                          </button>
                        </strong>
                        <p>
                          {api.DEMO
                            ? "TXT, Markdown, CSV, JSON, LOG · up to 2 MB · stored in this browser"
                            : "PDF, DOCX, TXT, Markdown, CSV, JSON, LOG · up to 10 MB · extracted on your server"}
                        </p>
                      </div>
                      {working && <LoaderCircle className="spin" size={18} />}
                    </div>
                    <div className="table-toolbar">
                      <h2>
                        Source library{" "}
                        <span className="count">{docs.length}</span>
                      </h2>
                      <label className="search-field">
                        <Search size={16} />
                        <input
                          aria-label="Search documents"
                          placeholder="Find a document…"
                          value={docQuery}
                          onChange={(e) => setDocQuery(e.target.value)}
                        />
                      </label>
                    </div>
                    <div className="document-list">
                      <div className="document-row table-head">
                        <span>DOCUMENT</span>
                        <span>STATUS</span>
                        <span>UPDATED</span>
                        <span>ACTIONS</span>
                      </div>
                      {filteredDocs.map((doc) => (
                        <div className="document-row" key={doc.id}>
                          <button
                            className="document-name"
                            onClick={() => showDocument(doc)}
                          >
                            <span className="file-icon">
                              <FileText size={19} />
                            </span>
                            <span>
                              <strong>{doc.title}</strong>
                              <small>
                                {doc.kind} · {doc.chunks} passages{" "}
                                {doc.sample ? "· Sample" : ""}
                              </small>
                            </span>
                          </button>
                          <span
                            className={
                              "pill " + (doc.status === "current" ? "good" : "")
                            }
                          >
                            {doc.status === "current" ? "Current" : "Archived"}
                          </span>
                          <span className="document-date">
                            {formatDate(doc.updated_at)}
                          </span>
                          <div className="document-actions">
                            <button
                              className="icon-button"
                              title={
                                doc.status === "current"
                                  ? "Archive document"
                                  : "Restore document"
                              }
                              aria-label={`${doc.status === "current" ? "Archive" : "Restore"} ${doc.title}`}
                              disabled={working}
                              onClick={() =>
                                action(async () => {
                                  await api.changeStatus(
                                    workspace,
                                    doc.id,
                                    doc.status === "current"
                                      ? "superseded"
                                      : "current",
                                  );
                                  await refresh();
                                  setSelected((ids) =>
                                    ids.filter((id) => id !== doc.id),
                                  );
                                })
                              }
                            >
                              {doc.status === "current" ? (
                                <Archive size={16} />
                              ) : (
                                <RefreshCw size={16} />
                              )}
                            </button>
                            {!api.DEMO && runtime?.embedding_model && (
                              <button
                                className="icon-button"
                                title="Reindex embeddings"
                                aria-label={`Reindex ${doc.title}`}
                                disabled={working}
                                onClick={() =>
                                  action(async () => {
                                    await api.reindex(workspace, doc.id);
                                    setNotice("Semantic index updated.");
                                  })
                                }
                              >
                                <Zap size={16} />
                              </button>
                            )}
                            <button
                              className="icon-button danger"
                              aria-label={`Delete ${doc.title}`}
                              disabled={working}
                              onClick={() => setConfirmDelete(doc)}
                            >
                              <Trash2 size={16} />
                            </button>
                          </div>
                        </div>
                      ))}
                      {!filteredDocs.length && (
                        <Empty
                          title={
                            docs.length
                              ? "No documents match"
                              : "Start with one good source"
                          }
                          text={
                            docs.length
                              ? "Try another search."
                              : "Add a runbook, a technical note, or a policy to make it searchable."
                          }
                        />
                      )}
                    </div>
                    <p className="footnote">
                      Duplicate content is detected within each workspace.
                      Archiving removes a document from future retrieval. Saved
                      investigations retain their evidence snapshots.
                    </p>
                    <button
                      className="subtle"
                      disabled={working}
                      onClick={() =>
                        action(async () => {
                          await api.seed();
                          await refresh();
                          setSpaces(await api.workspaces());
                          setNotice(
                            "Sample documents are available in Operations handbook and Product decisions.",
                          );
                        })
                      }
                    >
                      <RefreshCw size={14} />
                      Restore sample documents
                    </button>
                  </section>
                )}
                {view === "quality" && (
                  <section className="page-section">
                    <div className="page-heading">
                      <div>
                        <div className="eyebrow accent">
                          MAKE THE GAPS VISIBLE
                        </div>
                        <h1>Quality lab</h1>
                        <p>
                          Does the right question find the right source? Check
                          it before you trust it.
                        </p>
                      </div>
                      <button
                        className="primary"
                        disabled={working || !checks.length}
                        onClick={() =>
                          action(async () =>
                            setEvaluation(
                              await api.evaluate(workspace, checks),
                            ),
                          )
                        }
                      >
                        {working ? (
                          <LoaderCircle className="spin" size={16} />
                        ) : (
                          <FlaskConical size={16} />
                        )}
                        Run {checks.length} checks
                      </button>
                    </div>
                    <div className="quality-note">
                      <ShieldCheck size={22} />
                      <div>
                        <strong>
                          A retrieval check, not an accuracy score.
                        </strong>
                        <p>
                          Each check looks for expected documents in the top six
                          passages. A passing result does not prove the
                          generated answer is correct. Empty expectations test
                          that no evidence is returned.
                        </p>
                      </div>
                    </div>
                    {evaluation && (
                      <div className="evaluation-result" role="status">
                        <div>
                          <strong>
                            {evaluation.passed}
                            <span> / {evaluation.total}</span>
                          </strong>
                          <p>retrieval checks passed</p>
                        </div>
                        <div className="result-track">
                          <span
                            style={{
                              width: `${evaluation.total ? (evaluation.passed / evaluation.total) * 100 : 0}%`,
                            }}
                          />
                        </div>
                        <button
                          className="secondary"
                          onClick={() =>
                            download(
                              "localgpt-retrieval-checks.json",
                              JSON.stringify(evaluation, null, 2),
                              "application/json",
                            )
                          }
                        >
                          <ArrowDownToLine size={15} />
                          Export results
                        </button>
                      </div>
                    )}
                    <div className="check-list">
                      {checks.map((check, i) => {
                        const result = evaluation?.cases[i];
                        return (
                          <article className="check-card" key={i}>
                            <span
                              className={
                                "check-state " +
                                (result
                                  ? result.passed
                                    ? "passed"
                                    : "failed"
                                  : "")
                              }
                            >
                              {result ? (
                                result.passed ? (
                                  <Check size={16} />
                                ) : (
                                  <X size={16} />
                                )
                              ) : (
                                String(i + 1).padStart(2, "0")
                              )}
                            </span>
                            <div>
                              <h3>{check.question}</h3>
                              <p>
                                <span>Expected</span>
                                {check.expected.length ? (
                                  check.expected.map((id) => (
                                    <span className="document-tag" key={id}>
                                      {titleOf(id)}
                                    </span>
                                  ))
                                ) : (
                                  <span className="document-tag">
                                    No matching evidence
                                  </span>
                                )}
                              </p>
                              {result && (
                                <>
                                  <p>
                                    <span>Found</span>
                                    {result.found.length ? (
                                      result.found.map((id) => (
                                        <span className="document-tag" key={id}>
                                          {titleOf(id)}
                                        </span>
                                      ))
                                    ) : (
                                      <span className="document-tag">
                                        No passages
                                      </span>
                                    )}
                                  </p>
                                  {result.warnings?.map((w) => (
                                    <p className="inline-warning" key={w}>
                                      {w}
                                    </p>
                                  ))}
                                </>
                              )}
                            </div>
                            <button
                              className="icon-button"
                              aria-label={`Remove check ${i + 1}`}
                              onClick={() => {
                                updateChecks(checks.filter((_, n) => n !== i));
                                setEvaluation(null);
                              }}
                            >
                              <X size={15} />
                            </button>
                          </article>
                        );
                      })}
                    </div>
                    <form
                      className="add-check"
                      onSubmit={(e) => {
                        e.preventDefault();
                        if (!checkQuestion.trim()) return;
                        updateChecks([
                          ...checks,
                          {
                            question: checkQuestion.trim(),
                            expected: checkDocs,
                          },
                        ]);
                        setCheckQuestion("");
                        setCheckDocs([]);
                        setEvaluation(null);
                      }}
                    >
                      <div className="section-label">
                        ADD YOUR OWN CHECK <span>Up to 30 per run</span>
                      </div>
                      <label htmlFor="check-question">Question</label>
                      <input
                        id="check-question"
                        value={checkQuestion}
                        onChange={(e) => setCheckQuestion(e.target.value)}
                        placeholder="What should our runbooks be able to answer?"
                        maxLength={8000}
                      />
                      <fieldset>
                        <legend>
                          Expected documents{" "}
                          <span>Leave unchecked to expect no evidence</span>
                        </legend>
                        <div className="check-doc-options">
                          {currentDocs.map((d) => (
                            <label key={d.id}>
                              <input
                                type="checkbox"
                                checked={checkDocs.includes(d.id)}
                                onChange={(e) =>
                                  setCheckDocs(
                                    e.target.checked
                                      ? [...checkDocs, d.id]
                                      : checkDocs.filter((id) => id !== d.id),
                                  )
                                }
                              />
                              {d.title}
                            </label>
                          ))}
                        </div>
                      </fieldset>
                      <button
                        className="secondary"
                        disabled={!checkQuestion.trim() || checks.length >= 30}
                      >
                        <Plus size={15} />
                        Add check
                      </button>
                      <p className="footnote">
                        Checks added here last for this session. Export the
                        results to keep a review record.
                      </p>
                    </form>
                  </section>
                )}
                {view === "runtime" && (
                  <section className="page-section">
                    <div className="page-heading">
                      <div>
                        <div className="eyebrow accent">
                          KNOW WHAT IS ACTUALLY RUNNING
                        </div>
                        <h1>Runtime</h1>
                        <p>
                          Choose your model. Understand the boundary. Keep the
                          control.
                        </p>
                      </div>
                      <button className="secondary" onClick={loadRuntime}>
                        <RefreshCw size={16} />
                        Refresh status
                      </button>
                    </div>
                    {api.DEMO && (
                      <div className="quality-note">
                        <FlaskConical size={23} />
                        <div>
                          <strong>
                            This preview does not run an AI model.
                          </strong>
                          <p>
                            Search runs in your browser. Guided answers use
                            labeled samples; other questions show source
                            extracts. Browser documents and saved investigations
                            stay in this browser profile.
                          </p>
                        </div>
                      </div>
                    )}
                    <div className="runtime-grid">
                      {runtime?.providers.map((p) => (
                        <article className="runtime-card" key={p.id}>
                          <div className="runtime-heading">
                            <span className="runtime-icon">
                              <Server size={22} />
                            </span>
                            <span
                              className={
                                "pill " + (p.status === "ready" ? "good" : "")
                              }
                            >
                              {p.status.replaceAll("_", " ")}
                            </span>
                          </div>
                          <h2>{p.name}</h2>
                          <p>
                            {p.message ||
                              (p.id === "demo"
                                ? "A truthful, interactive product preview."
                                : p.status === "not_configured"
                                  ? "Set OPENAI_BASE_URL on the API server for vLLM, LM Studio or another compatible runtime."
                                  : "Models are discovered from your configured runtime.")}
                          </p>
                          <div className="model-list">
                            {p.models.map((m) => (
                              <div key={m.id}>
                                <span className="status-dot" />
                                <strong>{m.id}</strong>
                                {m.quantization && (
                                  <small>{m.quantization}</small>
                                )}
                              </div>
                            ))}
                          </div>
                          {p.running?.map((r) => (
                            <div className="footnote" key={r.name}>
                              {r.name} ·{" "}
                              {r.size_vram
                                ? `${(r.size_vram / 1024 ** 3).toFixed(1)} GiB model memory on GPU`
                                : "No GPU memory reported"}{" "}
                              · {r.context_length || "Unknown"} context tokens
                            </div>
                          ))}
                        </article>
                      ))}
                      <article className="runtime-card">
                        <div className="runtime-heading">
                          <span className="runtime-icon purple">
                            <Layers3 size={23} />
                          </span>
                          <span className="pill">
                            {runtime?.retrieval || "Unknown"}
                          </span>
                        </div>
                        <h2>Retrieval engine</h2>
                        <p>
                          {runtime?.embedding_model
                            ? `Embedding model: ${runtime.embedding_model}. Reindex existing documents to add semantic retrieval.`
                            : "Keyword retrieval works without an embedding model. Configure EMBED_MODEL locally for hybrid search."}
                        </p>
                        <div className="runtime-facts">
                          <span>Workspace isolation</span>
                          <strong>Per-workspace retrieval scope</strong>
                          <span>Archived documents</span>
                          <strong>Excluded from retrieval</strong>
                          <span>Automatic fallback</span>
                          <strong>Lexical only, with a warning</strong>
                        </div>
                      </article>
                    </div>
                    {!api.DEMO && runtime?.system && (
                      <div className="system-stats">
                        <div>
                          <span>HOST CPU</span>
                          <strong>{runtime.system.cpu_percent}%</strong>
                        </div>
                        <div>
                          <span>HOST MEMORY</span>
                          <strong>{runtime.system.memory_percent}%</strong>
                        </div>
                        <p>{runtime.system.scope}</p>
                      </div>
                    )}
                    <div className="setup-card">
                      <div>
                        <div className="eyebrow accent">
                          TAKE IT TO YOUR MACHINE
                        </div>
                        <h2>
                          Your documents.
                          <br />
                          Your model. Your workspace.
                        </h2>
                        <p>
                          Start the app with Docker, connect an installed Ollama
                          model, and load the sample investigation. The app does
                          not download model weights automatically.
                        </p>
                        <a
                          className="text-link"
                          href="https://github.com/Cramessar/local-gpt"
                          target="_blank"
                          rel="noreferrer"
                        >
                          Source & setup guide
                        </a>
                      </div>
                      <div className="terminal">
                        <div>
                          <span />
                          <span />
                          <span />
                          <strong>LOCAL SETUP</strong>
                        </div>
                        <pre>
                          <code>
                            git clone https://github.com/Cramessar/local-gpt.git
                            {"\n"}cd local-gpt{"\n"}docker compose up --build
                            {"\n"}
                            {"\n"}# Open http://localhost:5173
                          </code>
                        </pre>
                        <p>
                          Ollama on the host: port 11434
                          <br />
                          Compatible providers: server configuration
                        </p>
                      </div>
                    </div>
                    <div className="boundary-note">
                      <ShieldCheck size={18} />
                      <p>
                        <strong>
                          Designed for a single-user local deployment.
                        </strong>{" "}
                        Workspace separation is a retrieval boundary, not
                        multi-user authorization. Use authentication, access
                        controls, and an egress policy before a shared
                        deployment. Model endpoints are configured on the
                        server; no provider switches happen automatically.
                      </p>
                    </div>
                  </section>
                )}
              </>
            )}
          </main>
          <footer className="main-footer">
            <span>
              LOCALGPT <span className="muted">/</span> EVIDENCE WORKSPACE
            </span>
            <span>Findings you can follow back to the source.</span>
          </footer>
        </div>
      </div>
      {newSpace && (
        <div className="modal-backdrop" onClick={() => setNewSpace(false)}>
          <section
            role="dialog"
            aria-modal="true"
            aria-labelledby="workspace-title"
            className="modal"
            onClick={(e) => e.stopPropagation()}
          >
            <button
              className="modal-close icon-button"
              aria-label="Close workspace dialog"
              onClick={() => setNewSpace(false)}
            >
              <X size={20} />
            </button>
            <FolderPlus className="accent" size={28} />
            <h2 id="workspace-title">A space for your next question.</h2>
            <p>Keep a project’s documents and investigations together.</p>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                action(async () => {
                  const created = await api.createWorkspace(spaceName.trim());
                  setSpaces(await api.workspaces());
                  setWorkspace(created.id);
                  setNewSpace(false);
                  setSpaceName("");
                  setView("knowledge");
                });
              }}
            >
              <label htmlFor="workspace-name">Workspace name</label>
              <input
                id="workspace-name"
                autoFocus
                maxLength={80}
                value={spaceName}
                onChange={(e) => setSpaceName(e.target.value)}
                placeholder="e.g. Platform operations"
              />
              <button
                className="primary"
                disabled={working || !spaceName.trim()}
              >
                Create workspace
              </button>
            </form>
          </section>
        </div>
      )}
      {detail && (
        <div className="modal-backdrop" onClick={() => setDetail(null)}>
          <section
            role="dialog"
            aria-modal="true"
            aria-labelledby="document-title"
            className="modal document-modal"
            onClick={(e) => e.stopPropagation()}
          >
            <button
              className="modal-close icon-button"
              aria-label="Close document"
              onClick={() => setDetail(null)}
            >
              <X size={20} />
            </button>
            <div className="eyebrow accent">INDEXED SOURCE TEXT</div>
            <h2 id="document-title">{detail.title}</h2>
            <p>
              {detail.filename} ·{" "}
              {detail.status === "current" ? "Current" : "Archived"} ·{" "}
              {detail.passages?.length} passages
            </p>
            <div className="document-passages">
              {detail.passages?.map((p, i) => (
                <div key={p.id}>
                  <span className="eyebrow">
                    PASSAGE {i + 1}
                    {p.page ? ` · PAGE ${p.page}` : ""}
                  </span>
                  <pre>{p.text}</pre>
                </div>
              ))}
            </div>
          </section>
        </div>
      )}
      {confirmDelete && (
        <div className="modal-backdrop">
          <section
            role="alertdialog"
            aria-modal="true"
            aria-labelledby="delete-title"
            className="modal"
          >
            <h2 id="delete-title">Delete this source?</h2>
            <p>
              <strong>{confirmDelete.title}</strong> and its searchable passages
              will be removed. Saved investigations keep their evidence
              snapshots.
            </p>
            <div className="button-row">
              <button
                autoFocus
                className="secondary"
                onClick={() => setConfirmDelete(null)}
              >
                Keep document
              </button>
              <button
                className="danger-button"
                disabled={working}
                onClick={() =>
                  action(async () => {
                    await api.removeDocument(workspace, confirmDelete.id);
                    await refresh();
                    setSelected((ids) =>
                      ids.filter((id) => id !== confirmDelete.id),
                    );
                    setConfirmDelete(null);
                  })
                }
              >
                Delete source
              </button>
            </div>
          </section>
        </div>
      )}
    </>
  );
}

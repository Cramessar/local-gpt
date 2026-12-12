import Head from "next/head";
import { useEffect, useState } from "react";
import {
  Activity,
  Archive,
  ArrowLeft,
  ArrowRight,
  ArrowUpRight,
  Bot,
  CheckCircle2,
  ChevronRight,
  Clock3,
  Cloud,
  FileText,
  FolderOpen,
  HardDrive,
  LayoutDashboard,
  Menu,
  MoreHorizontal,
  Pause,
  Pencil,
  Play,
  PlugZap,
  Plus,
  Search,
  Settings2,
  ShieldCheck,
  Sparkles,
  Trash2,
  X,
} from "lucide-react";
import * as api from "../lib/station/client";
import { agentInput, recipes, scheduleLabel } from "../lib/station/logic.mjs";
import type {
  Agent,
  HubState,
  Profile,
  Recipe,
  Run,
} from "../lib/station/types";
import {
  Empty,
  Mark,
  RecipeIcon,
  Status,
  readable,
  stamp,
} from "../components/station/ui";
import {
  AgentWizard,
  ConnectionDialog,
  NameDialog,
  ProfileDialog,
  SetupDialog,
} from "../components/station/dialogs";
import { RunView } from "../components/station/RunView";
type Page = "overview" | "agents" | "workspaces" | "activity" | "connections";
const nav: { id: Page; label: string; icon: typeof Bot }[] = [
  { id: "overview", label: "Overview", icon: LayoutDashboard },
  { id: "agents", label: "My agents", icon: Bot },
  { id: "workspaces", label: "Workspaces", icon: FolderOpen },
  { id: "activity", label: "Run history", icon: Clock3 },
  { id: "connections", label: "Connections & models", icon: PlugZap },
];
const providerName = {
  anthropic: "Claude",
  openai: "OpenAI",
  ollama: "Ollama",
};
export default function StationPage() {
  const [data, setData] = useState<HubState | null>(null);
  const [page, setPage] = useState<Page>("overview");
  const [workspace, setWorkspace] = useState("");
  const [selected, setSelected] = useState<string | null>(null);
  const [runId, setRunId] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [wizard, setWizard] = useState<{
    recipe: Recipe;
    agent?: Agent;
  } | null>(null);
  const [workspaceModal, setWorkspaceModal] = useState(false);
  const [connectionModal, setConnectionModal] = useState(false);
  const [profileModal, setProfileModal] = useState<Profile | "new" | null>(
    null,
  );
  const [setup, setSetup] = useState(false);
  const [menu, setMenu] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const refresh = async () => setData(await api.getState());
  useEffect(() => {
    refresh().catch((e) => setError(e.message));
  }, []);
  const hasPending = data?.runs.some((r) =>
    ["queued", "running"].includes(r.status),
  );
  useEffect(() => {
    if (api.DEMO || !hasPending) return;
    const timer = setInterval(
      () => refresh().catch((e) => setError(e.message)),
      2000,
    );
    return () => clearInterval(timer);
  }, [hasPending]);
  async function act(action: () => Promise<unknown>, message = "") {
    setBusy(true);
    setError("");
    setNotice("");
    try {
      await action();
      await refresh();
      if (message) setNotice(message);
    } catch (e) {
      setError(
        e instanceof Error ? e.message : "Something went wrong. Try again.",
      );
    } finally {
      setBusy(false);
    }
  }
  function navigate(to: Page, space = "") {
    setNotice("");
    setError("");
    setPage(to);
    setWorkspace(space);
    setSelected(null);
    setRunId(null);
    setQuery("");
    setMenu(false);
  }
  async function run(agent: Agent) {
    await act(async () => {
      const created = await api.runAgent(agent.id);
      setRunId(created.id);
      setSelected(null);
      setPage("activity");
    });
  }
  function openRun(run: Run) {
    setRunId(run.id);
    setSelected(null);
    setPage("activity");
  }
  const agent = data?.agents.find((a) => a.id === selected);
  const currentRun = data?.runs.find((r) => r.id === runId);
  const agents =
    data?.agents.filter(
      (a) =>
        (!workspace || a.workspace_id === workspace) &&
        (a.name + " " + a.instructions)
          .toLowerCase()
          .includes(query.toLowerCase()),
    ) || [];
  const runs =
    data?.runs.filter(
      (r) =>
        (!workspace || r.workspace_id === workspace) &&
        r.agent_name.toLowerCase().includes(query.toLowerCase()),
    ) || [];
  const review = runs.filter((r) => r.status === "needs_review");
  const enabled = agents.filter((a) => a.enabled);
  const heading =
    agent?.name ||
    currentRun?.agent_name ||
    (workspace
      ? data?.workspaces.find((w) => w.id === workspace)?.name
      : nav.find((n) => n.id === page)?.label);

  function agentCard(item: Agent) {
    const last = data!.runs.find((r) => r.agent_id === item.id);
    const profile = data!.profiles.find((p) => p.id === item.profile_id);
    return (
      <article className="st-agent-card" key={item.id}>
        <div className="st-card-top">
          <RecipeIcon recipe={item.recipe} />
          <Status
            value={
              item.schedule.kind === "manual"
                ? "ready"
                : item.enabled
                  ? "scheduled"
                  : "paused"
            }
          />
          <button
            className="st-icon"
            aria-label={`Open ${item.name} settings`}
            onClick={() => {
              setSelected(item.id);
              setRunId(null);
            }}
          >
            <MoreHorizontal size={20} />
          </button>
        </div>
        <button
          className="st-card-title"
          onClick={() => {
            setSelected(item.id);
            setRunId(null);
          }}
        >
          <h3>{item.name}</h3>
        </button>
        <p className="st-agent-desc">{recipes[item.recipe].description}</p>
        <div className="st-agent-meta">
          <span>
            <FolderOpen size={14} />
            {data!.workspaces.find((w) => w.id === item.workspace_id)?.name}
          </span>
          <span>
            {profile ? (
              profile.provider === "ollama" ? (
                <HardDrive size={14} />
              ) : (
                <Cloud size={14} />
              )
            ) : (
              <ShieldCheck size={14} />
            )}{" "}
            {profile ? providerName[profile.provider] : "No AI needed"}
          </span>
        </div>
        <div className="st-card-schedule">
          <Clock3 size={14} />
          <span>{scheduleLabel(item.schedule)}</span>
        </div>
        <div className="st-card-bottom">
          <span>
            {last
              ? last.status === "needs_review"
                ? "A report is ready to review"
                : api.DEMO
                  ? "Sample run available"
                  : `Last run: ${readable(last.status)}`
              : "Ready for its first run"}
          </span>
          <button
            className="st-run-button"
            disabled={
              busy ||
              data!.runs.some(
                (r) =>
                  r.agent_id === item.id &&
                  ["queued", "running"].includes(r.status),
              )
            }
            onClick={() => run(item)}
            aria-label={`Run ${item.name}`}
          >
            <Play size={13} fill="currentColor" />
            Run
          </button>
        </div>
      </article>
    );
  }
  function runRows(items: Run[]) {
    return (
      <div className="st-run-list">
        {items.map((item) => (
          <button
            key={item.id}
            className="st-run-row"
            onClick={() => openRun(item)}
          >
            <RecipeIcon recipe={item.recipe} small />
            <span>
              <strong>{item.agent_name}</strong>
              <small>
                {stamp(item.created_at)} ·{" "}
                {item.sample ? "Sample run" : readable(item.trigger)}
              </small>
            </span>
            <Status value={item.status} />
            <ChevronRight size={16} />
          </button>
        ))}
      </div>
    );
  }

  return (
    <>
      <Head>
        <title>Automation Station · Your agents, at home</title>
        <meta
          name="description"
          content="A local-first home for helpful agents. Connect folders, choose models, schedule work and review the results."
        />
        <meta name="theme-color" content="#10151e" />
      </Head>
      <div className={`station st-app ${menu ? "menu-open" : ""}`}>
        {menu && (
          <button
            className="st-menu-scrim"
            aria-label="Close navigation"
            onClick={() => setMenu(false)}
          />
        )}
        <aside id="station-navigation" className="st-sidebar">
          <button className="st-brand" onClick={() => navigate("overview")}>
            <Mark />
            <span>
              automation
              <span>
                station<span className="st-brand-dot">.</span>
              </span>
            </span>
          </button>
          <div className="st-station-picker">
            <span className="st-avatar">CS</span>
            <span>
              Personal station
              <small>{api.DEMO ? "INTERACTIVE DEMO" : "LOCAL WORKSPACE"}</small>
            </span>
            <ShieldCheck size={16} />
          </div>
          <p className="st-nav-label">YOUR STATION</p>
          <nav aria-label="Main navigation">
            {nav.map(({ id, label, icon: Icon }) => (
              <button
                key={id}
                className={page === id && !workspace ? "active" : ""}
                onClick={() => navigate(id)}
              >
                <Icon size={18} />
                <span>{label}</span>
                {id === "activity" &&
                  !!data?.runs.filter((r) => r.status === "needs_review")
                    .length && (
                    <b>
                      {
                        data.runs.filter((r) => r.status === "needs_review")
                          .length
                      }
                    </b>
                  )}
              </button>
            ))}
          </nav>
          <div className="st-workspace-label">
            <p className="st-nav-label">WORKSPACES</p>
            <button
              className="st-icon"
              aria-label="Create workspace"
              onClick={() => setWorkspaceModal(true)}
            >
              <Plus size={16} />
            </button>
          </div>
          <div className="st-space-nav">
            {data?.workspaces.map((space, i) => (
              <button
                key={space.id}
                className={workspace === space.id ? "active" : ""}
                onClick={() => navigate("agents", space.id)}
              >
                <i className={i % 2 ? "violet" : "mint"} />
                <span>{space.name}</span>
                <small>
                  {
                    data.agents.filter((a) => a.workspace_id === space.id)
                      .length
                  }
                </small>
              </button>
            ))}
          </div>
          <div className="st-sidebar-bottom">
            <a href="/research">
              <Sparkles size={17} />
              Research & chat
              <ArrowUpRight size={14} />
            </a>
            <button onClick={() => setSetup(true)}>
              <HardDrive size={17} />
              Run on your machine
              <ArrowUpRight size={14} />
            </button>
            <div className="st-local-note">
              <span className="st-online-dot" />
              <div>
                {api.DEMO
                  ? "A preview of your station"
                  : "Your machine. Your workspace."}
                <small>
                  {api.DEMO
                    ? "Sample data · no live connections"
                    : "Folders stay under your control"}
                </small>
              </div>
            </div>
          </div>
        </aside>
        <div className="st-main">
          <header className="st-topbar">
            <div>
              <button
                className="st-icon st-mobile-menu"
                aria-label="Open navigation"
                aria-expanded={menu}
                aria-controls="station-navigation"
                onClick={() => setMenu(true)}
              >
                <Menu size={21} />
              </button>
              <span className="st-breadcrumb">Your station</span>
              <ChevronRight size={13} />
              <strong>{heading}</strong>
            </div>
            <div>
              <span className="st-preview-pill">
                {api.DEMO ? "DEMO" : "LOCAL"}
              </span>
              <button
                className="st-icon"
                title="Setup guide"
                aria-label="Open setup guide"
                onClick={() => setSetup(true)}
              >
                <Settings2 size={18} />
              </button>
              <span className="st-avatar small">CR</span>
            </div>
          </header>
          <main className="st-content">
            {error && (
              <div className="st-alert error" role="alert">
                <span>{error}</span>
                <button
                  className="st-icon"
                  aria-label="Dismiss error"
                  onClick={() => setError("")}
                >
                  <X size={17} />
                </button>
              </div>
            )}
            {notice && (
              <div className="st-alert" role="status">
                <CheckCircle2 size={18} />
                <span>{notice}</span>
                <button
                  className="st-icon"
                  aria-label="Dismiss notice"
                  onClick={() => setNotice("")}
                >
                  <X size={17} />
                </button>
              </div>
            )}
            {!data ? (
              <Empty
                title={
                  error
                    ? "Your station is unavailable"
                    : "Opening your station…"
                }
                detail={
                  error
                    ? "Check the local API service, then retry."
                    : "Getting your agents and workspaces ready."
                }
                action={
                  error && (
                    <button className="st-primary" onClick={() => act(refresh)}>
                      Retry
                    </button>
                  )
                }
              />
            ) : currentRun ? (
              <RunView
                run={currentRun}
                busy={busy}
                onBack={() => setRunId(null)}
                onRerun={(date) =>
                  act(async () => {
                    const created = await api.runAgent(
                      currentRun.agent_id,
                      date,
                    );
                    setRunId(created.id);
                  })
                }
                onReview={(lines) =>
                  act(
                    () => api.reviewRun(currentRun.id, lines),
                    "Line items saved. Totals recalculated.",
                  )
                }
                onApprove={() =>
                  act(
                    () => api.approveRun(currentRun.id),
                    api.DEMO
                      ? "Sample report approved. No external folder was changed."
                      : "Report approved.",
                  )
                }
              />
            ) : agent ? (
              <>
                <button className="st-back" onClick={() => setSelected(null)}>
                  <ArrowLeft size={16} />
                  All agents
                </button>
                <div className="st-page-heading">
                  <div className="st-detail-title">
                    <RecipeIcon recipe={agent.recipe} />
                    <div>
                      <span className="st-eyebrow">
                        {recipes[agent.recipe].category} AGENT · VERSION{" "}
                        {agent.revision}
                      </span>
                      <h1>{agent.name}</h1>
                    </div>
                  </div>
                  <div className="st-actions">
                    <button
                      className="st-secondary"
                      onClick={() => setWizard({ recipe: agent.recipe, agent })}
                    >
                      <Pencil size={16} />
                      Edit agent
                    </button>
                    <button
                      className="st-primary"
                      disabled={busy}
                      onClick={() => run(agent)}
                    >
                      <Play size={16} />
                      {api.DEMO ? "Try sample run" : "Run now"}
                    </button>
                  </div>
                </div>
                <div className="st-detail-grid">
                  <section className="st-panel">
                    <div className="st-section-heading">
                      <h2>The job</h2>
                      <Status
                        value={
                          agent.schedule.kind === "manual"
                            ? "ready"
                            : agent.enabled
                              ? "scheduled"
                              : "paused"
                        }
                      />
                    </div>
                    <p className="st-task-text">{agent.instructions}</p>
                    <div className="st-spec-list">
                      <div>
                        <span>Workspace</span>
                        <strong>
                          {
                            data.workspaces.find(
                              (w) => w.id === agent.workspace_id,
                            )?.name
                          }
                        </strong>
                      </div>
                      <div>
                        <span>Source</span>
                        <strong>
                          {
                            data.connections.find(
                              (c) => c.id === agent.source_id,
                            )?.name
                          }
                        </strong>
                      </div>
                      <div>
                        <span>Output</span>
                        <strong>
                          {data.connections.find(
                            (c) => c.id === agent.destination_id,
                          )?.name || "Save reports in this app"}
                        </strong>
                      </div>
                      <div>
                        <span>Model</span>
                        <strong>
                          {data.profiles.find((p) => p.id === agent.profile_id)
                            ?.name ||
                            "No AI needed · deterministic file operations"}
                        </strong>
                      </div>
                      <div>
                        <span>Schedule</span>
                        <strong>{scheduleLabel(agent.schedule)}</strong>
                      </div>
                      <div>
                        <span>Next run</span>
                        <strong>
                          {api.DEMO
                            ? "Demo only · runs locally after setup"
                            : agent.next_run
                              ? stamp(agent.next_run)
                              : "Manual or paused"}
                        </strong>
                      </div>
                    </div>
                    <div className="st-note">
                      <ShieldCheck size={18} />
                      <p>
                        {agent.recipe === "archive"
                          ? "Copies are retained when source files disappear. Source files are never deleted. Files removed before the first successful copy are not recoverable."
                          : agent.cloud_allowed
                            ? "This agent may send source document text to its selected cloud provider. Reports need your review before publication."
                            : "Cloud processing is disabled for this agent. Reports need your review before publication."}
                      </p>
                    </div>
                    <div className="st-actions">
                      <button
                        className="st-secondary"
                        disabled={busy}
                        onClick={() =>
                          act(() =>
                            api.saveAgent(
                              { ...agentInput(agent), enabled: !agent.enabled },
                              agent.id,
                            ),
                          )
                        }
                      >
                        {agent.enabled ? (
                          <Pause size={15} />
                        ) : (
                          <Play size={15} />
                        )}{" "}
                        {agent.enabled ? "Pause schedule" : "Enable schedule"}
                      </button>
                      <button
                        className="st-text-button danger"
                        disabled={busy}
                        onClick={() => {
                          if (
                            window.confirm(
                              `Remove ${agent.name}? Saved reports remain in run history.`,
                            )
                          )
                            act(async () => {
                              await api.remove("agents", agent.id);
                              setSelected(null);
                            });
                        }}
                      >
                        <Trash2 size={15} />
                        Remove agent
                      </button>
                    </div>
                  </section>
                  <section className="st-panel">
                    <div className="st-section-heading">
                      <h2>Recent work</h2>
                      <Activity size={18} />
                    </div>
                    {data.runs.some((r) => r.agent_id === agent.id) ? (
                      runRows(
                        data.runs
                          .filter((r) => r.agent_id === agent.id)
                          .slice(0, 8),
                      )
                    ) : (
                      <Empty
                        title="Ready when you are"
                        detail="Try a run and its steps, sources and report will appear here."
                      />
                    )}
                  </section>
                </div>
              </>
            ) : page === "overview" ? (
              <>
                <div className="st-hero">
                  <div>
                    <div className="st-eyebrow">
                      <span className="st-online-dot" />A LITTLE LESS BUSYWORK
                    </div>
                    <h1>
                      Your agents.
                      <br />
                      <span>A place to call home.</span>
                    </h1>
                    <p>
                      Give the routine a routine. Make room for everything else.
                    </p>
                    <button
                      className="st-primary"
                      onClick={() => setWizard({ recipe: "orders" })}
                    >
                      <Plus size={18} />
                      Create an agent
                      <ArrowUpRight size={16} />
                    </button>
                  </div>
                  <div className="st-hero-art" aria-hidden="true">
                    <div className="st-orbit orbit-one" />
                    <div className="st-orbit orbit-two" />
                    <div className="st-orbit-core">
                      <Mark size="large" />
                    </div>
                    <span className="st-orbit-node one">
                      <Archive size={24} />
                    </span>
                    <span className="st-orbit-node two">
                      <FileText size={24} />
                    </span>
                    <span className="st-orbit-node three">
                      <Sparkles size={22} />
                    </span>
                    <span className="st-orbit-label">A FEW GOOD HELPERS.</span>
                  </div>
                </div>
                <div className="st-stats">
                  <div>
                    <span>YOUR AGENTS</span>
                    <strong>
                      {agents.length.toString().padStart(2, "0")}
                      <small>purpose-built helpers</small>
                    </strong>
                  </div>
                  <div>
                    <span>SCHEDULES ENABLED</span>
                    <strong>
                      {enabled
                        .filter((a) => a.schedule.kind !== "manual")
                        .length.toString()
                        .padStart(2, "0")}
                      <small>
                        {api.DEMO
                          ? "example schedules"
                          : "running on your server"}
                      </small>
                    </strong>
                  </div>
                  <button onClick={() => navigate("activity")}>
                    <span>
                      NEEDS YOUR REVIEW
                      <ArrowUpRight size={15} />
                    </span>
                    <strong className={review.length ? "amber" : ""}>
                      {review.length.toString().padStart(2, "0")}
                      <small>
                        {review.length
                          ? "a human touch, then done"
                          : "all caught up"}
                      </small>
                    </strong>
                  </button>
                </div>
                <div className="st-dashboard-grid">
                  <div>
                    <section>
                      <div className="st-section-heading">
                        <h2>
                          Your little team<span>{agents.length}</span>
                        </h2>
                        <button
                          className="st-text-button"
                          onClick={() => navigate("agents")}
                        >
                          All agents
                          <ArrowRight size={15} />
                        </button>
                      </div>
                      <div className="st-agent-grid">
                        {agents.slice(0, 2).map(agentCard)}
                      </div>
                      {!agents.length && (
                        <Empty
                          title="Meet your first helper"
                          detail="Choose a template below and give it a workspace."
                        />
                      )}
                    </section>
                    <section className="st-template-section">
                      <div className="st-section-heading">
                        <h2>Start with a useful job</h2>
                        <span className="st-muted">Make it yours</span>
                      </div>
                      <div className="st-template-grid">
                        {(Object.keys(recipes) as Recipe[]).map((key) => (
                          <button
                            key={key}
                            className="st-template"
                            onClick={() => setWizard({ recipe: key })}
                          >
                            <RecipeIcon recipe={key} small />
                            <h3>
                              {recipes[key].name}
                              <ArrowUpRight size={15} />
                            </h3>
                            <p>{recipes[key].description}</p>
                          </button>
                        ))}
                      </div>
                    </section>
                  </div>
                  <div className="st-dashboard-side">
                    <section className="st-panel st-attention">
                      <div className="st-section-heading">
                        <h2>A moment of your time</h2>
                        <span className="st-amber-dot" />
                      </div>
                      {review.length ? (
                        <>
                          <span className="st-mini-label">READY TO REVIEW</span>
                          <h3>{review[0].agent_name}</h3>
                          <p>
                            {review[0].result.candidates?.some(
                              (c) => c.review === "pending",
                            )
                              ? "One document needs a second look. Check its line items before publishing the daily report."
                              : "Your agent has a draft ready. Take a look before it leaves the workspace."}
                          </p>
                          <button
                            className="st-secondary"
                            onClick={() => openRun(review[0])}
                          >
                            Review report
                            <ArrowRight size={16} />
                          </button>
                        </>
                      ) : (
                        <p>Nothing waiting on you. A good kind of quiet.</p>
                      )}
                    </section>
                    <section className="st-panel st-agenda">
                      <div className="st-section-heading">
                        <h2>On the schedule</h2>
                        <Clock3 size={17} />
                      </div>
                      {enabled
                        .filter((a) => a.schedule.kind !== "manual")
                        .map((item) => (
                          <button
                            key={item.id}
                            onClick={() => setSelected(item.id)}
                          >
                            <span
                              className={`st-agenda-dot ${recipes[item.recipe].color}`}
                            />
                            <span>
                              <strong>{item.name}</strong>
                              <small>{scheduleLabel(item.schedule)}</small>
                            </span>
                            <ChevronRight size={14} />
                          </button>
                        ))}
                      {!enabled.length && (
                        <p>Set a schedule when an agent is ready.</p>
                      )}
                      <p className="st-small-note">
                        {api.DEMO
                          ? "Preview schedules. Nothing runs in the background here."
                          : "Keep your local server running for scheduled work."}
                      </p>
                    </section>
                    <div className="st-model-callout">
                      <div>
                        <ShieldCheck size={17} />
                        <span>Different jobs. Different brains.</span>
                      </div>
                      <p>
                        Claude, OpenAI, or a model on your own machine. You
                        choose, agent by agent.
                      </p>
                      <button
                        className="st-text-button"
                        onClick={() => navigate("connections")}
                      >
                        Meet your connections
                        <ArrowUpRight size={14} />
                      </button>
                    </div>
                  </div>
                </div>
              </>
            ) : page === "agents" ? (
              <>
                <div className="st-page-heading">
                  <div>
                    <span className="st-eyebrow">YOUR LITTLE TEAM</span>
                    <h1>{workspace ? heading : "My agents"}</h1>
                    <p>A job, a workspace, and just the tools it needs.</p>
                  </div>
                  <button
                    className="st-primary"
                    onClick={() => setWizard({ recipe: "briefing" })}
                  >
                    <Plus size={17} />
                    Create an agent
                  </button>
                </div>
                <div className="st-filterbar">
                  <label className="st-search">
                    <Search size={17} />
                    <input
                      placeholder="Find an agent…"
                      aria-label="Search agents"
                      value={query}
                      onChange={(e) => setQuery(e.target.value)}
                    />
                  </label>
                  <span>{agents.length} agents</span>
                </div>
                <div className="st-agent-grid three">
                  {agents.map(agentCard)}
                </div>
                {!agents.length && (
                  <Empty
                    title="A little room to grow"
                    detail="Create an agent for this workspace, or try a different search."
                  />
                )}
              </>
            ) : page === "workspaces" ? (
              <>
                <div className="st-page-heading">
                  <div>
                    <span className="st-eyebrow">
                      A HOME FOR EACH KIND OF WORK
                    </span>
                    <h1>Workspaces</h1>
                    <p>
                      Keep personal files, business orders, and research in
                      their own spaces.
                    </p>
                  </div>
                  <button
                    className="st-primary"
                    onClick={() => setWorkspaceModal(true)}
                  >
                    <Plus size={17} />
                    New workspace
                  </button>
                </div>
                <div className="st-workspaces-grid">
                  {data.workspaces.map((space, i) => (
                    <button
                      key={space.id}
                      className="st-workspace-card"
                      onClick={() => navigate("agents", space.id)}
                    >
                      <span
                        className={`st-recipe-icon ${i % 2 ? "violet" : "mint"}`}
                      >
                        <FolderOpen size={27} />
                      </span>
                      <ArrowUpRight size={19} />
                      <h2>{space.name}</h2>
                      <p>
                        {space.description ||
                          "Agents and their outputs, together."}
                      </p>
                      <div>
                        <span>
                          {
                            data.agents.filter(
                              (a) => a.workspace_id === space.id,
                            ).length
                          }{" "}
                          agents
                        </span>
                        <span>
                          {
                            data.runs.filter((r) => r.workspace_id === space.id)
                              .length
                          }{" "}
                          runs
                        </span>
                      </div>
                    </button>
                  ))}
                </div>
                <div className="st-note">
                  <FolderOpen size={19} />
                  <p>
                    A workspace organizes agents and reports. Each agent can
                    access only its selected mounted folder. Workspaces are
                    organizational boundaries, not separate user accounts.
                  </p>
                </div>
              </>
            ) : page === "activity" ? (
              <>
                <div className="st-page-heading">
                  <div>
                    <span className="st-eyebrow">
                      THE WORK, WITH THE RECEIPTS
                    </span>
                    <h1>Run history</h1>
                    <p>
                      See what ran, what it read, and what needs your attention.
                    </p>
                  </div>
                  <span className="st-outline-pill">
                    {review.length} awaiting review
                  </span>
                </div>
                <div className="st-filterbar">
                  <label className="st-search">
                    <Search size={17} />
                    <input
                      aria-label="Search run history"
                      placeholder="Find an agent’s work…"
                      value={query}
                      onChange={(e) => setQuery(e.target.value)}
                    />
                  </label>
                  <span>Latest {runs.length} runs</span>
                </div>
                <section className="st-panel st-history">
                  {runs.length ? (
                    runRows(runs)
                  ) : (
                    <Empty
                      title="Your first run starts the story"
                      detail="Run an agent to save its steps, sources and report here."
                    />
                  )}
                </section>
              </>
            ) : (
              <>
                <div className="st-page-heading">
                  <div>
                    <span className="st-eyebrow">
                      GIVE YOUR AGENTS THE RIGHT TOOLS
                    </span>
                    <h1>Connections & models</h1>
                    <p>
                      Your folders. Your providers. A different setup for every
                      agent.
                    </p>
                  </div>
                  <button
                    className="st-secondary"
                    onClick={() => setSetup(true)}
                  >
                    <HardDrive size={16} />
                    Local setup
                  </button>
                </div>
                {api.DEMO && (
                  <div className="st-note">
                    <ShieldCheck size={19} />
                    <p>
                      These are sample connections. Configure real folder mounts
                      and API keys in your local app. This preview never
                      collects credentials or accesses your computer.
                    </p>
                  </div>
                )}
                <div className="st-section-heading">
                  <h2>Folders & destinations</h2>
                  <button
                    className="st-secondary"
                    onClick={() => setConnectionModal(true)}
                  >
                    <Plus size={15} />
                    Connect a folder
                  </button>
                </div>
                <div className="st-connections-grid">
                  {data.connections.map((c) => (
                    <section key={c.id} className="st-connection-card">
                      <span
                        className={`st-recipe-icon small ${c.kind === "archive" ? "mint" : "blue"}`}
                      >
                        {c.kind === "archive" ? (
                          <HardDrive size={20} />
                        ) : (
                          <FolderOpen size={20} />
                        )}
                      </span>
                      <div>
                        <h3>{c.name}</h3>
                        <p>{c.folder || "Root folder"}</p>
                        <small>
                          {c.kind === "archive"
                            ? "Output · writable archive"
                            : "Input · read only"}
                        </small>
                      </div>
                      <button
                        className="st-icon"
                        aria-label={`Remove ${c.name}`}
                        disabled={busy}
                        onClick={() =>
                          act(() => api.remove("connections", c.id))
                        }
                      >
                        <Trash2 size={15} />
                      </button>
                      <button
                        className="st-text-button"
                        disabled={busy}
                        onClick={() =>
                          act(async () => {
                            const result = await api.testConnection(
                              "connections",
                              c.id,
                            );
                            setNotice(result.note);
                          })
                        }
                      >
                        Test connection
                        <ArrowUpRight size={14} />
                      </button>
                    </section>
                  ))}
                </div>
                <div className="st-section-heading st-spaced">
                  <h2>Model profiles</h2>
                  <button
                    className="st-secondary"
                    onClick={() => setProfileModal("new")}
                  >
                    <Plus size={15} />
                    Add a model
                  </button>
                </div>
                <div className="st-profile-grid">
                  {data.profiles.map((p) => (
                    <section
                      key={p.id}
                      className={`st-profile-card ${p.provider}`}
                    >
                      <div className="st-profile-logo">
                        {p.provider === "anthropic" ? (
                          <Sparkles size={24} />
                        ) : p.provider === "ollama" ? (
                          <HardDrive size={24} />
                        ) : (
                          <Activity size={24} />
                        )}
                        <span>{providerName[p.provider]}</span>
                        <span className="st-outline-pill">
                          {p.provider === "ollama" ? "Local" : "Cloud"}
                        </span>
                      </div>
                      <h3>{p.name}</h3>
                      <p>{p.model}</p>
                      <small>
                        {api.DEMO
                          ? "Example profile · no API key stored"
                          : p.provider === "ollama"
                            ? "Uses your server’s Ollama connection"
                            : p.has_key
                              ? "API key encrypted on the server"
                              : "API key required"}
                      </small>
                      <div className="st-actions">
                        <button
                          className="st-secondary"
                          onClick={() => setProfileModal(p)}
                        >
                          <Pencil size={14} />
                          Configure
                        </button>
                        <button
                          className="st-text-button"
                          disabled={busy}
                          onClick={() =>
                            act(async () => {
                              const result = await api.testConnection(
                                "profiles",
                                p.id,
                              );
                              setNotice(
                                result.note +
                                  (result.selected_visible === false
                                    ? " The configured model was not in the returned catalog."
                                    : ""),
                              );
                            })
                          }
                        >
                          Test
                          <ArrowUpRight size={14} />
                        </button>
                        <button
                          className="st-icon"
                          aria-label={`Remove ${p.name}`}
                          disabled={busy}
                          onClick={() =>
                            act(() => api.remove("profiles", p.id))
                          }
                        >
                          <Trash2 size={14} />
                        </button>
                      </div>
                    </section>
                  ))}
                </div>
                <div className="st-note">
                  <ShieldCheck size={19} />
                  <p>
                    Each agent uses the model you select. There is no silent
                    switch to another provider. Folder Keeper and structured
                    order calculations do not need an AI model.
                  </p>
                </div>
              </>
            )}
            <footer className="st-footer">
              <span>
                <Mark />
                Helpful by design. Yours by default.
              </span>
              <span>
                {api.DEMO
                  ? "Interactive preview · sample data · browser storage"
                  : "Automation Station · local server"}
              </span>
            </footer>
          </main>
        </div>
      </div>
      {wizard && data && (
        <AgentWizard
          data={data}
          recipe={wizard.recipe}
          agent={wizard.agent}
          initialWorkspace={workspace}
          onClose={() => setWizard(null)}
          onSaved={async (value) => {
            await refresh();
            setWizard(null);
            setSelected(value.id);
            setRunId(null);
            setPage("agents");
          }}
        />
      )}
      {workspaceModal && (
        <NameDialog
          title="Create a workspace"
          label="Workspace name"
          placeholder="e.g. Customer orders"
          detail="A place for related agents and their reports. You’ll choose the actual folders when you set up an agent."
          onClose={() => setWorkspaceModal(false)}
          save={async (name) => {
            await api.createWorkspace(name);
            await refresh();
            setWorkspaceModal(false);
          }}
        />
      )}
      {connectionModal && data && (
        <ConnectionDialog
          data={data}
          onClose={() => setConnectionModal(false)}
          onSaved={async () => {
            await refresh();
            setConnectionModal(false);
          }}
        />
      )}
      {profileModal && (
        <ProfileDialog
          profile={profileModal === "new" ? undefined : profileModal}
          onClose={() => setProfileModal(null)}
          onSaved={async () => {
            await refresh();
            setProfileModal(null);
          }}
        />
      )}
      {setup && <SetupDialog onClose={() => setSetup(false)} />}
    </>
  );
}

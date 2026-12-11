import { useState } from "react";
import {
  ArrowLeft,
  ArrowRight,
  ArrowUpRight,
  Check,
  FolderOpen,
  HardDrive,
  Loader2,
  Plus,
  ShieldCheck,
} from "lucide-react";
import * as api from "../../lib/station/client";
import {
  agentInput,
  recipes,
  scheduleLabel,
} from "../../lib/station/logic.mjs";
import type {
  Agent,
  AgentInput,
  Connection,
  HubState,
  Profile,
  Recipe,
} from "../../lib/station/types";
import { Modal, RecipeIcon } from "./ui";
const providerName = {
  anthropic: "Claude",
  openai: "OpenAI",
  ollama: "Ollama",
};
export function AgentWizard({
  data,
  recipe,
  agent,
  initialWorkspace,
  onClose,
  onSaved,
}: {
  data: HubState;
  recipe: Recipe;
  agent?: Agent;
  initialWorkspace: string;
  onClose: () => void;
  onSaved: (agent: Agent) => Promise<void>;
}) {
  const [form, setForm] = useState<AgentInput>(() =>
    agent
      ? agentInput(agent)
      : {
          ...api.defaultAgent(recipe, data),
          ...(initialWorkspace ? { workspace_id: initialWorkspace } : {}),
        },
  );
  const [step, setStep] = useState(0),
    [error, setError] = useState(""),
    [saving, setSaving] = useState(false);
  const profile = data.profiles.find((p) => p.id === form.profile_id);
  const cloud = !!profile && profile.provider !== "ollama";
  const update = (value: Partial<AgentInput>) =>
    setForm((previous) => ({ ...previous, ...value }));
  function next() {
    setError("");
    if (step === 0 && (!form.name.trim() || !form.instructions.trim())) {
      setError("Give the agent a name and a task.");
      return;
    }
    if (
      step === 1 &&
      (!form.workspace_id ||
        !form.source_id ||
        (form.recipe === "archive" && !form.destination_id))
    ) {
      setError(
        "Choose a workspace and input folder, plus an archive destination for Folder Keeper.",
      );
      return;
    }
    setStep(step + 1);
  }
  async function submit() {
    setSaving(true);
    setError("");
    try {
      const value = await api.saveAgent(form, agent?.id);
      await onSaved(value);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setSaving(false);
    }
  }
  return (
    <Modal
      title={agent ? "Edit your agent" : "Give a job a helper"}
      onClose={onClose}
      wide
    >
      <div className="st-wizard-steps">
        {["The job", "Its workspace", "Model & rhythm"].map((name, i) => (
          <span
            key={name}
            className={i === step ? "active" : i < step ? "done" : ""}
          >
            <b>{i < step ? <Check size={13} /> : i + 1}</b>
            {name}
          </span>
        ))}
      </div>
      <div className="st-modal-body">
        {error && (
          <div role="alert" className="st-alert error">
            {error}
          </div>
        )}
        {step === 0 ? (
          <>
            <h3>What can we take off your plate?</h3>
            <p className="st-muted">
              Start with a bounded job. You can shape the instructions from
              there.
            </p>
            <div className="st-recipe-choices">
              {(Object.keys(recipes) as Recipe[]).map((key) => (
                <button
                  key={key}
                  className={form.recipe === key ? "selected" : ""}
                  onClick={() =>
                    update({
                      recipe: key,
                      name: recipes[key].name,
                      instructions: recipes[key].task,
                      profile_id:
                        key === "archive" ? "" : data.profiles[0]?.id || "",
                      cloud_allowed: false,
                    })
                  }
                >
                  <RecipeIcon recipe={key} small />
                  <strong>{recipes[key].name}</strong>
                  <small>{recipes[key].category}</small>
                </button>
              ))}
            </div>
            <label className="st-field">
              Agent name
              <input
                value={form.name}
                onChange={(e) => update({ name: e.target.value })}
                maxLength={80}
                placeholder="Give your helper a name"
              />
            </label>
            <label className="st-field">
              Describe the task
              <textarea
                rows={4}
                value={form.instructions}
                maxLength={4000}
                onChange={(e) => update({ instructions: e.target.value })}
              />
            </label>
            <div className="st-note">
              <ShieldCheck size={18} />
              <p>
                {form.recipe === "briefing"
                  ? "Your instructions shape a read-only report. This agent cannot execute code, send messages or change source files."
                  : "This recipe follows a fixed workflow. Your description documents its purpose; it cannot grant new tools or change the archive and accounting rules."}
              </p>
            </div>
          </>
        ) : step === 1 ? (
          <>
            <h3>Every agent needs a place to work.</h3>
            <p className="st-muted">
              Only the selected source folder is available to this agent.
            </p>
            <label className="st-field">
              Workspace
              <select
                value={form.workspace_id}
                onChange={(e) => update({ workspace_id: e.target.value })}
              >
                <option value="">Choose a workspace</option>
                {data.workspaces.map((w) => (
                  <option value={w.id} key={w.id}>
                    {w.name}
                  </option>
                ))}
              </select>
            </label>
            <label className="st-field">
              Read files from
              <select
                value={form.source_id}
                onChange={(e) => update({ source_id: e.target.value })}
              >
                <option value="">Choose an input folder</option>
                {data.connections
                  .filter((c) => c.kind === "folder")
                  .map((c) => (
                    <option value={c.id} key={c.id}>
                      {c.name} / {c.folder}
                    </option>
                  ))}
              </select>
            </label>
            <label className="st-field">
              {form.recipe === "archive"
                ? "Preserve versions in"
                : "Publish approved reports to"}
              <select
                value={form.destination_id}
                onChange={(e) => update({ destination_id: e.target.value })}
              >
                <option value="">
                  {form.recipe === "archive"
                    ? "Choose an archive destination"
                    : "Keep reports in this app"}
                </option>
                {data.connections
                  .filter((c) => c.kind === "archive")
                  .map((c) => (
                    <option value={c.id} key={c.id}>
                      {c.name} / {c.folder}
                    </option>
                  ))}
              </select>
            </label>
            {!data.connections.length && (
              <div className="st-alert">
                Connect a mounted folder in Connections & models first, then
                come back to finish this agent.
              </div>
            )}
            <div className="st-note">
              <FolderOpen size={18} />
              <p>
                {form.recipe === "orders"
                  ? "CSV, XLSX and JSON use named order columns. PDF, DOCX and text orders use the selected model to propose line items for your review. Scanned documents need OCR before use."
                  : form.recipe === "archive"
                    ? "This is a versioned copy, not a recycle bin interceptor. Keep files downloaded locally so the agent can preserve them before a deletion syncs."
                    : "Supports text PDF, DOCX, TXT, Markdown, CSV, JSON and XLSX. Sources are cited in the report; the model’s conclusions still need review."}
              </p>
            </div>
          </>
        ) : (
          <>
            <h3>The right brain. The right rhythm.</h3>
            <p className="st-muted">
              Choose who handles the thinking and when the work should happen.
            </p>
            <label className="st-field">
              Model profile
              <select
                disabled={form.recipe === "archive"}
                value={form.profile_id}
                onChange={(e) =>
                  update({ profile_id: e.target.value, cloud_allowed: false })
                }
              >
                <option value="">
                  {form.recipe === "archive"
                    ? "No AI needed — verified file operations"
                    : "No AI — structured orders only"}
                </option>
                {form.recipe !== "archive" &&
                  data.profiles.map((p) => (
                    <option value={p.id} key={p.id}>
                      {p.name} · {p.provider === "ollama" ? "local" : "cloud"}
                    </option>
                  ))}
              </select>
            </label>
            {cloud && (
              <label className="st-check">
                <input
                  type="checkbox"
                  checked={form.cloud_allowed}
                  onChange={(e) => update({ cloud_allowed: e.target.checked })}
                />
                <span>
                  Allow this agent to send source document text to{" "}
                  {providerName[profile!.provider]}. Customer names and order
                  details may be included.
                </span>
              </label>
            )}
            <div className="st-form-row">
              <label className="st-field">
                Run this job
                <select
                  value={form.schedule.kind}
                  onChange={(e) =>
                    update({
                      schedule: {
                        ...form.schedule,
                        kind: e.target.value as AgentInput["schedule"]["kind"],
                      },
                    })
                  }
                >
                  <option value="manual">When I ask</option>
                  <option value="interval">At an interval</option>
                  <option value="daily">Every day</option>
                </select>
              </label>
              {form.schedule.kind === "daily" && (
                <label className="st-field">
                  At
                  <input
                    type="time"
                    value={form.schedule.time}
                    onChange={(e) =>
                      update({
                        schedule: { ...form.schedule, time: e.target.value },
                      })
                    }
                  />
                </label>
              )}
              {form.schedule.kind === "interval" && (
                <label className="st-field">
                  Every (minutes)
                  <input
                    type="number"
                    min={5}
                    max={10080}
                    value={form.schedule.minutes}
                    onChange={(e) =>
                      update({
                        schedule: {
                          ...form.schedule,
                          minutes: Number(e.target.value),
                        },
                      })
                    }
                  />
                </label>
              )}
            </div>
            <label className="st-field">
              Timezone
              <input
                value={form.schedule.timezone}
                onChange={(e) =>
                  update({
                    schedule: { ...form.schedule, timezone: e.target.value },
                  })
                }
                placeholder="America/New_York"
              />
            </label>
            {form.schedule.kind !== "manual" && (
              <label className="st-check">
                <input
                  type="checkbox"
                  checked={form.enabled}
                  onChange={(e) => update({ enabled: e.target.checked })}
                />
                <span>
                  Enable this schedule when I save. The local server must stay
                  running.
                </span>
              </label>
            )}
            <div className="st-plan">
              <span className="st-mini-label">YOUR AGENT’S PLAN</span>
              <p>
                <strong>{form.name}</strong> will read{" "}
                <strong>
                  {data.connections.find((c) => c.id === form.source_id)?.name}
                </strong>
                ,{" "}
                {form.recipe === "archive"
                  ? "preserve verified file versions"
                  : form.recipe === "orders"
                    ? "check daily orders and prepare a report"
                    : "prepare a report using your instructions"}
                ,{" "}
                {form.schedule.kind === "manual"
                  ? "when you run it"
                  : scheduleLabel(form.schedule).toLowerCase()}
                .
              </p>
              <small>
                {api.DEMO
                  ? "This saves a demo configuration. Runs use sample files and responses."
                  : form.recipe === "archive"
                    ? "Copy operations are automatic on each run; source files stay untouched."
                    : "Reports wait for your approval before being written to the output folder."}
              </small>
            </div>
          </>
        )}
      </div>
      <div className="st-modal-footer">
        <button
          className="st-secondary"
          onClick={() => (step ? setStep(step - 1) : onClose())}
        >
          {step ? <ArrowLeft size={15} /> : null}
          {step ? "Back" : "Cancel"}
        </button>
        {step < 2 ? (
          <button className="st-primary" onClick={next}>
            Continue
            <ArrowRight size={16} />
          </button>
        ) : (
          <button
            className="st-primary"
            disabled={saving || (cloud && !form.cloud_allowed)}
            onClick={submit}
          >
            {saving ? (
              <Loader2 size={16} className="spin" />
            ) : (
              <Check size={16} />
            )}
            Save agent
          </button>
        )}
      </div>
    </Modal>
  );
}

export function NameDialog({
  title,
  label,
  placeholder,
  detail,
  onClose,
  save,
}: {
  title: string;
  label: string;
  placeholder: string;
  detail: string;
  onClose: () => void;
  save: (name: string) => Promise<void>;
}) {
  const [name, setName] = useState(""),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false);
  return (
    <Modal title={title} onClose={onClose}>
      <form
        onSubmit={async (e) => {
          e.preventDefault();
          setBusy(true);
          try {
            await save(name.trim());
          } catch (err) {
            setError((err as Error).message);
          } finally {
            setBusy(false);
          }
        }}
      >
        <div className="st-modal-body">
          <p className="st-muted">{detail}</p>
          <label className="st-field">
            {label}
            <input
              autoFocus
              required
              maxLength={80}
              placeholder={placeholder}
              value={name}
              onChange={(e) => setName(e.target.value)}
            />
          </label>
          {error && (
            <p className="st-error-text" role="alert">
              {error}
            </p>
          )}
        </div>
        <div className="st-modal-footer">
          <button type="button" className="st-secondary" onClick={onClose}>
            Cancel
          </button>
          <button className="st-primary" disabled={busy || !name.trim()}>
            <Plus size={16} />
            Create workspace
          </button>
        </div>
      </form>
    </Modal>
  );
}
export function ConnectionDialog({
  data,
  onClose,
  onSaved,
}: {
  data: HubState;
  onClose: () => void;
  onSaved: () => Promise<void>;
}) {
  const [form, setForm] = useState<Omit<Connection, "id">>({
    name: "",
    kind: "folder",
    root_id: data.roots[0]?.id || "",
    folder: "",
  });
  const [error, setError] = useState(""),
    [busy, setBusy] = useState(false);
  return (
    <Modal title="Connect a folder" onClose={onClose}>
      <form
        onSubmit={async (e) => {
          e.preventDefault();
          setBusy(true);
          try {
            await api.saveConnection(form);
            await onSaved();
          } catch (err) {
            setError((err as Error).message);
          } finally {
            setBusy(false);
          }
        }}
      >
        <div className="st-modal-body">
          <p className="st-muted">
            Use a folder synced to your PC/server or a mounted NAS. It must
            already exist within an allowed root.
          </p>
          <label className="st-field">
            Connection name
            <input
              required
              maxLength={80}
              value={form.name}
              placeholder="e.g. Customer order inbox"
              onChange={(e) => setForm({ ...form, name: e.target.value })}
            />
          </label>
          <label className="st-field">
            Use it as
            <select
              value={form.kind}
              onChange={(e) =>
                setForm({
                  ...form,
                  kind: e.target.value as Connection["kind"],
                  root_id: "",
                })
              }
            >
              <option value="folder">Input folder (read only)</option>
              <option value="archive">Output / NAS archive (writable)</option>
            </select>
          </label>
          <label className="st-field">
            Mounted root
            <select
              required
              value={form.root_id}
              onChange={(e) => setForm({ ...form, root_id: e.target.value })}
            >
              <option value="">Choose a mounted root</option>
              {data.roots
                .filter((r) => form.kind === "folder" || r.writable)
                .map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.name}
                  </option>
                ))}
            </select>
          </label>
          <label className="st-field">
            Folder within that root
            <input
              value={form.folder}
              placeholder="e.g. Studio/Orders (blank for root)"
              onChange={(e) => setForm({ ...form, folder: e.target.value })}
            />
          </label>
          {!data.roots.length && (
            <div className="st-alert">
              No roots are mounted. Follow Local setup to add your source and
              NAS paths, then restart the app.
            </div>
          )}
          <div className="st-note">
            <FolderOpen size={18} />
            <p>
              {api.DEMO
                ? "This saves a sample connection only; it cannot read a folder on your machine."
                : "Choose “Always keep on this device” in OneDrive for input files. Online-only placeholders may not be readable by the container."}
            </p>
          </div>
          {error && (
            <p className="st-error-text" role="alert">
              {error}
            </p>
          )}
        </div>
        <div className="st-modal-footer">
          <button className="st-secondary" type="button" onClick={onClose}>
            Cancel
          </button>
          <button className="st-primary" disabled={busy || !form.root_id}>
            Connect folder
            <ArrowRight size={16} />
          </button>
        </div>
      </form>
    </Modal>
  );
}
export function ProfileDialog({
  profile,
  onClose,
  onSaved,
}: {
  profile?: Profile;
  onClose: () => void;
  onSaved: () => Promise<void>;
}) {
  const [form, setForm] = useState({
    name: profile?.name || "",
    provider: profile?.provider || "ollama",
    model: profile?.model || "",
    api_key: "",
    workspace_header: profile?.workspace_header || "",
  });
  const [error, setError] = useState(""),
    [busy, setBusy] = useState(false);
  return (
    <Modal
      title={profile ? "Configure model profile" : "Add a model profile"}
      onClose={onClose}
    >
      <form
        autoComplete="off"
        onSubmit={async (e) => {
          e.preventDefault();
          setBusy(true);
          try {
            await api.saveProfile(form, profile?.id);
            await onSaved();
          } catch (err) {
            setError((err as Error).message);
          } finally {
            setBusy(false);
          }
        }}
      >
        <div className="st-modal-body">
          <label className="st-field">
            Profile name
            <input
              required
              maxLength={80}
              value={form.name}
              onChange={(e) => setForm({ ...form, name: e.target.value })}
              placeholder="e.g. Claude for documents"
            />
          </label>
          <label className="st-field">
            Provider
            <select
              disabled={!!profile}
              value={form.provider}
              onChange={(e) =>
                setForm({
                  ...form,
                  provider: e.target.value as Profile["provider"],
                  api_key: "",
                  model: "",
                })
              }
            >
              <option value="ollama">Ollama · local</option>
              <option value="anthropic">Claude · Anthropic API</option>
              <option value="openai">OpenAI API</option>
            </select>
          </label>
          <label className="st-field">
            Model ID
            <input
              required
              maxLength={160}
              value={form.model}
              placeholder="Exact model ID from your provider or Ollama"
              onChange={(e) => setForm({ ...form, model: e.target.value })}
            />
          </label>
          {form.provider !== "ollama" && (
            <label className="st-field">
              API key
              <input
                type="password"
                name="station-provider-key"
                autoComplete="new-password"
                disabled={api.DEMO}
                value={form.api_key}
                placeholder={
                  api.DEMO
                    ? "Configure securely in your local app"
                    : profile?.has_key
                      ? "Leave blank to keep the current key"
                      : "Paste your API key"
                }
                onChange={(e) => setForm({ ...form, api_key: e.target.value })}
              />
            </label>
          )}
          {form.provider === "anthropic" && (
            <label className="st-field">
              Anthropic workspace ID (if required)
              <input
                value={form.workspace_header}
                onChange={(e) =>
                  setForm({ ...form, workspace_header: e.target.value })
                }
                placeholder="For an organization-scoped API key"
              />
            </label>
          )}
          <div className="st-note">
            <ShieldCheck size={18} />
            <p>
              {api.DEMO
                ? "Demo profiles save names and model preferences only. API key entry is disabled."
                : form.provider === "ollama"
                  ? "Uses the Ollama server address configured in your local app. Choose an installed model that can follow structured extraction instructions."
                  : "Keys are encrypted in the server database and never returned to the browser. Back up the master key separately. Provider charges and data policies still apply."}
            </p>
          </div>
          {error && (
            <p className="st-error-text" role="alert">
              {error}
            </p>
          )}
        </div>
        <div className="st-modal-footer">
          <button className="st-secondary" type="button" onClick={onClose}>
            Cancel
          </button>
          <button className="st-primary" disabled={busy}>
            <Check size={16} />
            Save profile
          </button>
        </div>
      </form>
    </Modal>
  );
}

export function SetupDialog({ onClose }: { onClose: () => void }) {
  return (
    <Modal title="A station on your own machine" onClose={onClose} wide>
      <div className="st-modal-body st-setup">
        <div className="st-note">
          <HardDrive size={20} />
          <p>
            The local app runs the scheduler, reads mounted folders, calls your
            selected models, and stores your reports. The web preview is a safe
            place to try the workflow.
          </p>
        </div>
        <ol>
          <li>
            <strong>Get the app and start it with Docker.</strong>
            <p>Use the Automation Station branch until the update is merged.</p>
            <pre>
              git clone --branch codex/automation-station
              https://github.com/Cramessar/local-gpt.git{`\n`}cd local-gpt{`\n`}
              docker compose up --build -d
            </pre>
            <p>
              Open <code>http://localhost:5173</code>. Docker Desktop with WSL2
              is the recommended Windows path.
            </p>
          </li>
          <li>
            <strong>Mount your input and output folders.</strong>
            <p>
              Copy <code>compose.folders.example.yml</code> to{" "}
              <code>compose.folders.yml</code> and replace the two host paths.
              Input is mounted read-only; the NAS output is writable. Create a
              .station-root file in each mounted root: station-input for the
              source, station-nas for the NAS. These markers make a disconnected
              or incorrect mount stop the job.
            </p>
            <pre>
              docker compose -f docker-compose.yml -f compose.folders.yml up -d
            </pre>
            <p>
              Keep OneDrive input files downloaded locally. Make sure the NAS is
              mounted and writable by the container. A missing mount must stop
              the run.
            </p>
          </li>
          <li>
            <strong>Connect folders and model profiles.</strong>
            <p>
              Add a folder connection, then an Ollama, Claude, or OpenAI model
              profile. Assign the profile per agent; test with a small sample
              folder before enabling its schedule.
            </p>
          </li>
          <li>
            <strong>Review a run, then give it a rhythm.</strong>
            <p>
              Folder Keeper makes verified copies without deleting sources.
              Orders and briefings wait for approval before publishing. PDF/DOCX
              order lines require confirmation; scanned documents need OCR
              first.
            </p>
          </li>
        </ol>
        <div className="st-note">
          <ShieldCheck size={19} />
          <p>
            Designed for one trusted operator on localhost. No multi-user
            accounts or public deployment authentication. Back up the database,
            archive and encryption master key. Initial limits: 500 files, 10 MB
            per file and 100 MB per run.
          </p>
        </div>
        <a
          className="st-secondary"
          href="https://github.com/Cramessar/local-gpt/tree/codex/automation-station"
          target="_blank"
          rel="noreferrer"
        >
          Open the project
          <ArrowUpRight size={16} />
        </a>
      </div>
    </Modal>
  );
}

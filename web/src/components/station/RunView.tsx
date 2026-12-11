import { useEffect, useState } from "react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import {
  Activity,
  ArrowLeft,
  ArrowRight,
  Check,
  Download,
  FileText,
  Loader2,
  Sparkles,
} from "lucide-react";
import * as api from "../../lib/station/client";
import type { Run, OrderLine } from "../../lib/station/types";
import { Empty, Status, stamp } from "./ui";
export function RunView({
  run,
  busy,
  onBack,
  onReview,
  onApprove,
  onRerun,
}: {
  run: Run;
  busy: boolean;
  onBack: () => void;
  onReview: (lines: OrderLine[]) => Promise<void>;
  onApprove: () => Promise<void>;
  onRerun: (date: string) => Promise<void>;
}) {
  const [edits, setEdits] = useState<OrderLine[]>(
    run.result.candidates?.map((c) => ({
      ...c,
      include: c.review !== "excluded",
    })) || [],
  );
  const [savedReview, setSavedReview] = useState(false);
  const dirty =
    JSON.stringify(edits) !==
    JSON.stringify(
      run.result.candidates?.map((c) => ({
        ...c,
        include: c.review !== "excluded",
      })) || [],
    );
  const [reportDate, setReportDate] = useState(run.report_date);
  const [rerunError, setRerunError] = useState("");
  useEffect(() => {
    setEdits(
      run.result.candidates?.map((c) => ({
        ...c,
        include: c.review !== "excluded",
      })) || [],
    );
    setSavedReview(false);
    setReportDate(run.report_date);
  }, [run.id, run.result.candidates]);
  const pending = run.result.candidates?.some((c) => c.review === "pending");
  const active = ["queued", "running"].includes(run.status);
  return (
    <>
      <button className="st-back" onClick={onBack}>
        <ArrowLeft size={16} />
        Run history
      </button>
      <div className="st-page-heading">
        <div>
          <span className="st-eyebrow">
            {run.sample ? "SAMPLE RUN" : "RUN REPORT"} · {stamp(run.created_at)}
          </span>
          <h1>{run.agent_name}</h1>
          <div className="st-inline-status">
            <Status value={run.status} />
            <span>
              {run.report_date} ·{" "}
              {run.config?.profile?.name || "No AI required"}
            </span>
          </div>
        </div>
        <div className="st-actions">
          {run.markdown && (
            <button
              className="st-secondary"
              onClick={() => api.download(run, !api.DEMO)}
            >
              <Download size={16} />
              {api.DEMO ? "Export Markdown" : "Download DOCX"}
            </button>
          )}
          {run.status === "needs_review" && (
            <button
              className="st-primary"
              disabled={busy || pending || dirty}
              onClick={onApprove}
            >
              <Check size={17} />
              {api.DEMO ? "Approve sample" : "Approve & publish"}
            </button>
          )}
        </div>
      </div>
      {run.sample && (
        <div className="st-note">
          <Sparkles size={18} />
          <p>
            Fictional files and sample responses. Totals and review edits work
            in this preview; no model was called and no external files were
            changed.
          </p>
        </div>
      )}
      {run.error && (
        <div className="st-alert error" role="alert">
          {run.error}
        </div>
      )}
      {active && (
        <div className="st-alert">
          <Loader2 className="spin" size={18} />
          Your agent is working. You can leave this page; the local server will
          keep the run going.
        </div>
      )}
      <div className="st-report-layout">
        <div>
          {!!edits.length && run.status === "needs_review" && (
            <section className="st-panel st-review-panel">
              <div className="st-section-heading">
                <h2>Check the document line items</h2>
                <span className="st-outline-pill">{edits.length} to check</span>
              </div>
              <p>
                AI extraction proposes the values below. Compare each one with
                its source, correct it, or exclude it. Only confirmed lines
                enter the totals.
              </p>
              {edits.map((line, i) => (
                <div className="st-review-line" key={line.id}>
                  <div className="st-review-source">
                    <FileText size={17} />
                    <strong>{line.source}</strong>
                    <label className="st-check">
                      <input
                        type="checkbox"
                        checked={line.include}
                        onChange={(e) =>
                          setEdits(
                            edits.map((l, n) =>
                              n === i ? { ...l, include: e.target.checked } : l,
                            ),
                          )
                        }
                      />
                      Include
                    </label>
                  </div>
                  <blockquote>
                    {line.evidence ||
                      "No supporting quote returned. Open the original source to verify."}
                  </blockquote>
                  {!line.evidence_found && (
                    <p className="st-error-text">
                      The quote was not found verbatim in the source. Verify
                      against the original before confirming.
                    </p>
                  )}
                  <div className="st-review-fields">
                    {(
                      [
                        ["order_id", "Order ID"],
                        ["line_id", "Line ID"],
                        ["date", "Date"],
                        ["customer", "Customer"],
                        ["item", "Item"],
                        ["quantity", "Quantity"],
                        ["unit_price", "Unit price"],
                        ["currency", "Currency"],
                      ] as const
                    ).map(([field, label]) => (
                      <label className="st-field" key={field}>
                        {label}
                        <input
                          aria-label={`${label} for ${line.source}`}
                          disabled={!line.include}
                          value={line[field]}
                          onChange={(e) => {
                            setSavedReview(false);
                            setEdits(
                              edits.map((l, n) =>
                                n === i ? { ...l, [field]: e.target.value } : l,
                              ),
                            );
                          }}
                        />
                      </label>
                    ))}
                  </div>
                </div>
              ))}
              <div className="st-actions">
                <button
                  className="st-primary"
                  disabled={busy}
                  onClick={async () => {
                    await onReview(edits);
                    setSavedReview(true);
                  }}
                >
                  <Check size={16} />
                  Save reviewed lines
                </button>
                {savedReview && !pending && !dirty && (
                  <span className="st-muted">Ready to publish</span>
                )}
              </div>
            </section>
          )}
          {run.result.totals && (
            <div className="st-total-strip">
              <div>
                <span>VALIDATED SUBTOTAL</span>
                <strong>
                  {Object.entries(run.result.totals)
                    .map(
                      ([currency, total]) =>
                        `${currency} ${Number(total).toLocaleString([], { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`,
                    )
                    .join(" · ") || "No validated totals"}
                </strong>
                <small>
                  {run.result.orders} orders · {run.result.lines?.length}{" "}
                  accepted lines · tax, shipping & discounts excluded
                </small>
              </div>
              <FileText size={29} />
            </div>
          )}
          <section className="st-panel st-report-paper">
            <div className="st-report-paper-head">
              <span>
                <FileText size={16} />
                {run.status === "needs_review"
                  ? "DRAFT REPORT"
                  : "SAVED REPORT"}
              </span>
              {run.sample && <span>SAMPLE</span>}
            </div>
            {run.markdown ? (
              <div className="st-markdown">
                <ReactMarkdown remarkPlugins={[remarkGfm]}>
                  {run.markdown}
                </ReactMarkdown>
              </div>
            ) : (
              <Empty
                title={
                  active
                    ? "The report will appear here"
                    : "No report was produced"
                }
                detail={
                  active
                    ? "Your agent is checking its workspace."
                    : "Check the run status and try again after correcting the problem."
                }
              />
            )}
          </section>
        </div>
        <aside>
          <section className="st-panel st-timeline">
            <div className="st-section-heading">
              <h2>How it got here</h2>
              <Activity size={17} />
            </div>
            {run.steps.map((step, i) => (
              <div className="st-timeline-step" key={i}>
                <span>
                  <Check size={12} />
                </span>
                <div>
                  <strong>{step.title}</strong>
                  <p>{step.detail}</p>
                  <small>{stamp(step.at)}</small>
                </div>
              </div>
            ))}
            {!run.steps.length && (
              <p className="st-muted">Waiting for the local worker.</p>
            )}
          </section>
          <section className="st-panel st-run-context">
            <h3>Run details</h3>
            <dl>
              <dt>Workspace</dt>
              <dd>{run.config?.source?.name || run.workspace_id}</dd>
              <dt>Agent version</dt>
              <dd>{run.config?.agent?.revision || "1"}</dd>
              <dt>Processing</dt>
              <dd>
                {run.sample
                  ? "Sample data only"
                  : run.config?.profile?.provider === "ollama"
                    ? "Local model"
                    : run.config?.profile
                      ? "Selected cloud provider"
                      : "No model needed"}
              </dd>
              <dt>Output</dt>
              <dd>
                {run.published_file ||
                  run.config?.destination?.name ||
                  "Saved in this app"}
              </dd>
            </dl>
          </section>
          {run.recipe === "orders" && (
            <section className="st-panel">
              <h3>Another day?</h3>
              <p className="st-muted">
                Daily schedules use the local calendar date. Run a previous date
                manually if needed.
              </p>
              <label className="st-field">
                Report date
                <input
                  type="date"
                  value={reportDate}
                  onChange={(e) => setReportDate(e.target.value)}
                />
              </label>
              <button
                className="st-secondary"
                disabled={busy || !reportDate}
                onClick={async () => {
                  try {
                    await onRerun(reportDate);
                  } catch (e) {
                    setRerunError((e as Error).message);
                  }
                }}
              >
                Create dated report
                <ArrowRight size={15} />
              </button>
              {rerunError && (
                <p className="st-error-text" role="alert">
                  {rerunError}
                </p>
              )}
            </section>
          )}
        </aside>
      </div>
    </>
  );
}

import { useEffect, useState } from "react";
import { api, ChainTimeline as ChainData, Job } from "../api";
import { StatusBadge, RiskBadge, fmt } from "./StatusBadge";

interface Props { job: Job; onClose: () => void; }

export default function ChainTimelineModal({ job, onClose }: Props) {
  const [chain,   setChain]   = useState<ChainData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error,   setError]   = useState("");

  useEffect(() => {
    api.getChain(job.id)
      .then(setChain)
      .catch((e: any) => setError(e.message))
      .finally(() => setLoading(false));
  }, [job.id]);

  const tl = job.timeline;

  const CAT_COLOR: Record<string, string> = {
    order:      "#3b82f6",
    production: "#16a34a",
    qc:         "#d97706",
    dispatch:   "#7c3aed",
    delivery:   "#d13e56",
    payment:    "#059669",
  };
  const CAT_LABEL: Record<string, string> = {
    order: "Order", production: "Production", qc: "QC",
    dispatch: "Dispatch", delivery: "Delivery", payment: "Payment",
  };

  const steps = [
    { label: "Order Received",             date: tl.order_date,        done: true,                   cat: "order"      },
    { label: "Pre-Production",             date: tl.production_start,  done: true,                   cat: "order"      },
    { label: "Production Start (Planned)", date: tl.production_start,  done: true,                   cat: "production" },
    { label: "Production Start (Actual)",  date: tl.prod_start_actual, done: !!tl.prod_start_actual, cat: "production" },
    { label: "Production End (Actual)",    date: tl.prod_end_actual,   done: !!tl.prod_end_actual,   cat: "production" },
    { label: "QC Start",                   date: tl.qc_start_date,     done: !!tl.qc_start_date,     cat: "qc"         },
    { label: "QC Completed",               date: tl.qc_end_date,       done: !!tl.qc_end_date,       cat: "qc"         },
    { label: "Dispatched",                 date: tl.dispatch_date,     done: !!tl.dispatch_date,     cat: "dispatch"   },
    { label: "Predicted Delivery",         date: tl.predicted_date,    done: true,                   cat: "delivery"   },
    { label: "Payment & Closure",          date: tl.payment_date,      done: !!tl.payment_date,      cat: "payment"    },
  ];

  const doneCount   = steps.filter(s => s.done).length;
  const progressPct = Math.round((doneCount / steps.length) * 100);

  return (
    <div className="modal-overlay" onClick={e => e.target === e.currentTarget && onClose()}>
      <div className="modal-box">

        <div className="modal-header">
          <div>
            <h2 className="modal-title">{job.id} — Full Timeline</h2>
            <p className="modal-sub">{job.customer} | {job.machine_name}</p>
          </div>
          <button onClick={onClose} className="modal-close">✕</button>
        </div>

        <div className="modal-body">
          {loading && <p className="loading-state animate-pulse">Loading...</p>}
          {error   && <div className="alert-error">{error}</div>}

          {chain && (
            <>
              {/* Summary grid */}
              <div className="modal-summary-grid">
                {[
                  { label: "Order Qty",   val: `${(job.order_qty ?? 0).toLocaleString()} pcs` },
                  { label: "Total Qty",   val: `${(job.total_qty ?? 0).toLocaleString()} pcs` },
                  { label: "Metres",      val: `${(job.metres_to_produce ?? 0).toFixed(0)} m` },
                  { label: "Excess %",    val: `${job.excess_pct}%` },
                  { label: "Shift Hours", val: `${job.shift_hours} hrs` },
                  { label: "Prod Days",   val: `${job.production_days} day(s)` },
                ].map((c, i) => (
                  <div key={i} className="modal-summary-item">
                    <p className="modal-summary-label">{c.label}</p>
                    <p className="modal-summary-val">{c.val}</p>
                  </div>
                ))}
              </div>

              {/* Status & Risk */}
              <div className="modal-badges-row">
                <StatusBadge label={job.status} />
                <RiskBadge label={job.risk} />
                {job.timeline.confirmed_by && (
                  <span className="modal-confirmed-by">Confirmed by {job.timeline.confirmed_by}</span>
                )}
              </div>

              {/* Timeline */}
              <p className="modal-section-label">Timeline</p>
              <div className="ct-progress-bar">
                <div className="ct-progress-fill" style={{ width: `${progressPct}%` }} />
              </div>
              <p className="ct-progress-label">{doneCount} of {steps.length} stages complete ({progressPct}%)</p>

              <div className="ct-steps">
                {steps.map((s, idx) => {
                  const isLast    = idx === steps.length - 1;
                  const isDone    = s.done;
                  const isActive  = !isDone && steps[idx - 1]?.done;
                  const color     = CAT_COLOR[s.cat] ?? "#6b7280";
                  const nodeStyle = isDone
                    ? { background: color, borderColor: color, color: "#fff" }
                    : isActive
                    ? { background: "#fff", borderColor: color, color: color }
                    : { background: "#f3f4f6", borderColor: "#d1d5db", color: "#9ca3af" };
                  const lineColor = isDone ? color : "#e5e7eb";
                  return (
                    <div key={idx} className="ct-step">
                      <div className="ct-spine">
                        <div className={`ct-node${isActive ? " ct-node--active" : ""}`} style={nodeStyle}>
                          {isDone ? "✓" : idx + 1}
                        </div>
                        {!isLast && <div className="ct-connector" style={{ background: lineColor }} />}
                      </div>
                      <div className={`ct-content${isDone ? "" : " ct-content--pending"}`}>
                        <span className="ct-cat-badge" style={{ background: `${color}18`, color }}>
                          {CAT_LABEL[s.cat]}
                        </span>
                        <p className="ct-step-label">{s.label}</p>
                        <p className={`ct-step-date${isDone && s.date ? "" : " ct-step-date--pending"}`}>
                          {s.date ? fmt(s.date) : "Pending"}
                        </p>
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* QC Results */}
              {job.qc.qa_passed !== null && (
                <div className="modal-info-section">
                  <p className="modal-section-label">QC Results</p>
                  <div className="modal-info-grid">
                    <div className="modal-info-item">
                      <span className="modal-info-label">QA Passed: </span>
                      <span className="modal-info-val">{job.qc.qa_passed ? "✅ Yes" : "❌ No"}</span>
                    </div>
                    <div className="modal-info-item">
                      <span className="modal-info-label">Labels Passed: </span>
                      <span className="modal-info-val">{(job.qc.labels_passed ?? 0).toLocaleString()}</span>
                    </div>
                    <div className="modal-info-item">
                      <span className="modal-info-label">Labels Rejected: </span>
                      <span className="modal-info-val-red">{(job.qc.labels_rejected ?? 0).toLocaleString()}</span>
                    </div>
                    {job.qc.rejection_reason && (
                      <div className="modal-info-item">
                        <span className="modal-info-label">Reason: </span>
                        <span className="modal-info-val">{job.qc.rejection_reason}</span>
                      </div>
                    )}
                  </div>
                </div>
              )}

              {/* Dispatch Details */}
              {job.dispatch.courier_name && (
                <div className="modal-info-section">
                  <p className="modal-section-label">Dispatch Details</p>
                  <div className="modal-info-grid">
                    <div className="modal-info-item">
                      <span className="modal-info-label">Courier: </span>
                      <span className="modal-info-val">{job.dispatch.courier_name}</span>
                    </div>
                    <div className="modal-info-item">
                      <span className="modal-info-label">Tracking: </span>
                      <span className="modal-info-val">{job.dispatch.tracking_no}</span>
                    </div>
                    <div className="modal-info-item">
                      <span className="modal-info-label">Boxes: </span>
                      <span className="modal-info-val">{job.dispatch.box_count}</span>
                    </div>
                    <div className="modal-info-item">
                      <span className="modal-info-label">Weight: </span>
                      <span className="modal-info-val">{job.dispatch.weight_kg} kg</span>
                    </div>
                  </div>
                </div>
              )}

              {/* Change History */}
              <p className="modal-section-label">
                Change History {chain.change_history.length > 0 && `(${chain.change_history.length})`}
              </p>
              {chain.change_history.length === 0 ? (
                <div className="modal-change-empty">No changes recorded.</div>
              ) : (
                <div className="modal-change-list">
                  {chain.change_history.map((log, idx) => {
                    const entryCls = log.field.includes("Prediction")
                      ? "modal-change-entry modal-change-entry--prediction"
                      : log.reason?.includes("Cascade")
                      ? "modal-change-entry modal-change-entry--cascade"
                      : "modal-change-entry";
                    const impactCls = log.impact?.includes("At Risk") ? "mci-risk"
                      : log.impact?.includes("Slight") ? "mci-slight" : "mci-ok";
                    return (
                      <div key={idx} className={entryCls}>
                        <div className="modal-change-meta">
                          <span className="modal-change-planner">{log.planner}</span>
                          <span className="modal-change-time">{log.timestamp}</span>
                        </div>
                        <p className="modal-change-field">{log.field}</p>
                        {log.old_value && log.new_value && (
                          <span className="modal-change-diff">{fmt(log.old_value)} → {fmt(log.new_value)}</span>
                        )}
                        {log.impact && (
                          <span className={`modal-change-impact-badge ${impactCls}`}>{log.impact}</span>
                        )}
                        <p className="modal-change-reason">Reason: {log.reason}</p>
                      </div>
                    );
                  })}
                </div>
              )}
            </>
          )}
        </div>

        <div className="modal-footer">
          <button onClick={onClose} className="modal-footer-close">Close</button>
        </div>
      </div>
    </div>
  );
}

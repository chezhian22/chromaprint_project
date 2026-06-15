import { useState, useEffect } from "react";
import { api, Job, AgentCheckResponse } from "../api";
import { StatusBadge, fmt } from "./StatusBadge";

interface Props { job: Job; planner: string; onClose: () => void; onSaved: () => void; }

function fmtDate(d: string) {
  if (!d) return "—";
  const [y, m, day] = d.split("-");
  return `${day}/${m}/${y}`;
}

export default function ScheduleChangeModal({ job, planner, onClose, onSaved }: Props) {
  const [newStart,    setNewStart]    = useState(job.timeline.production_start ?? "");
  const [newDelivery, setNewDelivery] = useState(job.timeline.confirmed_date   ?? "");
  const [reason,      setReason]      = useState("");
  const [agent,       setAgent]       = useState<AgentCheckResponse | null>(null);
  const [checking,    setChecking]    = useState(false);
  const [saving,      setSaving]      = useState(false);
  const [error,       setError]       = useState("");

  // Run agent check whenever production start changes from the original
  useEffect(() => {
    if (newStart === (job.timeline.production_start ?? "")) { setAgent(null); return; }
    setChecking(true);
    setError("");
    api.agentCheck(job.id, newStart, planner)
      .then(setAgent)
      .catch((e: any) => setError(e.message))
      .finally(() => setChecking(false));
  }, [newStart]);

  // Compute delivery date diff vs original
  const delDiff = (() => {
    if (!newDelivery || !job.timeline.confirmed_date) return null;
    const diff = (new Date(newDelivery).getTime() - new Date(job.timeline.confirmed_date).getTime()) / 86400000;
    if (diff === 0) return null;
    return diff > 0
      ? { label: `+${diff} day${diff > 1 ? "s" : ""} later`, sev: diff <= 2 ? "warning" : "danger" }
      : { label: `${Math.abs(diff)} day${Math.abs(diff) > 1 ? "s" : ""} earlier`, sev: "ok" };
  })();

  async function handleSave() {
    if (!newStart && !newDelivery) { setError("Change at least one date."); return; }
    if (!reason.trim())            { setError("Reason is required.");        return; }
    setSaving(true); setError("");
    try {
      await api.changeJob(job.id, planner, newStart || null, newDelivery || null, reason, job.version);
      onSaved();
      onClose();
    } catch (e: any) { setError(e.message); }
    finally { setSaving(false); }
  }

  return (
    <div className="scmodal-overlay" onClick={e => e.target === e.currentTarget && onClose()}>
      <div className="scmodal-box">

        <div className="scmodal-header">
          <div className="scmodal-header-left">
            <p className="scmodal-job-id">{job.id} — Change Schedule</p>
            <p className="scmodal-job-sub">{job.customer} · {job.machine_name}</p>
          </div>
          <div className="scmodal-header-right">
            <StatusBadge label={job.status} />
            <button onClick={onClose} className="scmodal-close">✕</button>
          </div>
        </div>

        <div className="scmodal-body">
          {/* Current values */}
          <div className="scmodal-current">
            <div>
              <span className="scmodal-date-label">Current Prod. Start</span>
              <p className="scmodal-date-val">{fmt(job.timeline.production_start)}</p>
            </div>
            <div>
              <span className="scmodal-date-label">Current Confirmed Delivery</span>
              <p className="scmodal-date-val">{fmt(job.timeline.confirmed_date)}</p>
            </div>
          </div>

          {error && <div className="alert-error" style={{ fontSize: "0.75rem", padding: "0.5rem 0.75rem" }}>{error}</div>}

          {/* Date inputs */}
          <div className="scmodal-grid-2">
            <div>
              <label className="scmodal-label">New Production Start</label>
              <input type="date" className="scmodal-input"
                value={newStart}
                onChange={e => setNewStart(e.target.value)} />
            </div>
            <div>
              <label className="scmodal-label">New Confirmed Delivery</label>
              <input type="date" className="scmodal-input"
                value={newDelivery}
                onChange={e => setNewDelivery(e.target.value)} />
              {delDiff && (
                <div className={`sc-impact sc-impact--${delDiff.sev}`}>
                  Delivery impact: <strong>{delDiff.label}</strong>
                </div>
              )}
            </div>
          </div>

          {/* Agent check feedback */}
          {checking && (
            <p className="sc-checking">Checking machine availability…</p>
          )}
          {agent && (
            <div className={`sc-agent sc-agent--${agent.severity}`}>
              <p className="sc-agent-msg">{agent.message}</p>
              {agent.impact.length > 0 && (
                <ul className="sc-agent-impacts">
                  {agent.impact.map((im, idx) => (
                    <li key={idx} className="sc-agent-impact-row">
                      <span>
                        <strong>{im.job_id}</strong> ({im.customer}):&nbsp;
                        {fmtDate(im.current_delivery)} → {fmtDate(im.projected_delivery)}
                      </span>
                      <span className={`sc-risk-pill sc-risk-pill--${
                        im.risk === "At Risk"      ? "danger"  :
                        im.risk === "Slight Delay" ? "warning" : "ok"
                      }`}>{im.risk}</span>
                    </li>
                  ))}
                </ul>
              )}
              <p className="sc-agent-time">Checked at {agent.checked_at}</p>
            </div>
          )}

          {/* Reason */}
          <div className="scmodal-reason">
            <label className="scmodal-label">Reason <span className="req">*</span></label>
            <input type="text" className="scmodal-input"
              placeholder="e.g. Customer requested earlier delivery"
              value={reason}
              onChange={e => setReason(e.target.value)} />
          </div>
        </div>

        <div className="scmodal-footer">
          <button onClick={handleSave} disabled={saving || checking} className="scmodal-save">
            {saving ? "Saving…" : "Apply Change"}
          </button>
          <button onClick={onClose} className="scmodal-cancel">Cancel</button>
        </div>
      </div>
    </div>
  );
}

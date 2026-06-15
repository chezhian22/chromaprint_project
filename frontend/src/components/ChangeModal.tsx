import { useState, useEffect } from "react";
import { api, Job, AgentCheckResponse } from "../api.ts";

interface Props {
  job: Job;
  planner: string;
  onClose: () => void;
  onSaved: () => void;
}

const SEVERITY_CLS: Record<string, string> = {
  ok:      "bg-emerald-50 border-l-4 border-emerald-500 text-emerald-900",
  warning: "bg-amber-50 border-l-4 border-amber-500 text-amber-900",
  danger:  "bg-red-50 border-l-4 border-red-500 text-red-900",
};

const inputCls = "w-full border border-gray-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-[#f0a5b0]";

function fmtDate(d: string) {
  if (!d) return "—";
  const [y, m, day] = d.split("-");
  return `${day}/${m}/${y}`;
}

export default function ChangeModal({ job, planner, onClose, onSaved }: Props) {
  const [newStart, setNewStart] = useState(job.production_start);
  const [newDel,   setNewDel]   = useState(job.confirmed_date);
  const [reason,   setReason]   = useState("");
  const [agent,    setAgent]    = useState<AgentCheckResponse | null>(null);
  const [checking, setChecking] = useState(false);
  const [saving,   setSaving]   = useState(false);
  const [error,    setError]    = useState("");

  const today = new Date().toISOString().slice(0, 10);

  useEffect(() => {
    if (newStart === job.production_start) { setAgent(null); return; }
    setChecking(true);
    setError("");
    api.agentCheck(job.id, newStart, planner)
      .then(setAgent)
      .catch((e: any) => setError(e.message))
      .finally(() => setChecking(false));
  }, [newStart]);

  const delDiff = (() => {
    if (!newDel || !job.confirmed_date) return null;
    const diff = (new Date(newDel).getTime() - new Date(job.confirmed_date).getTime()) / 86400000;
    if (diff === 0) return null;
    return diff > 0
      ? { label: `+${diff} day${diff > 1 ? "s" : ""} delay`, sev: diff <= 2 ? "warning" : "danger" }
      : { label: `${Math.abs(diff)} day${Math.abs(diff) > 1 ? "s" : ""} earlier`, sev: "ok" };
  })();

  async function handleConfirm() {
    if (!reason.trim()) { setError("Please enter a reason."); return; }
    setSaving(true);
    try {
      await api.changeJob(
        job.id, planner,
        newStart !== job.production_start ? newStart : null,
        newDel   !== job.confirmed_date   ? newDel   : null,
        reason, job.version
      );
      onSaved();
      onClose();
    } catch (e: any) {
      setError(e.message);
    } finally {
      setSaving(false);
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4"
      style={{ background: "rgba(0,0,0,0.45)" }}
      onClick={(e) => e.target === e.currentTarget && onClose()}
    >
      <div className="bg-white rounded-2xl w-full max-w-md shadow-2xl overflow-y-auto max-h-[90vh]">

        <div className="px-6 py-4 border-b border-gray-100">
          <p className="text-xs text-gray-400 mb-0.5">
            Planner: <strong className="text-gray-700">{planner}</strong>
          </p>
          <h2 className="text-base font-semibold text-gray-900">{job.id}</h2>
          <p className="text-sm text-gray-500">{job.customer} — {job.machine_name}</p>
        </div>

        <div className="px-6 py-4 space-y-4">
          <div>
            <label className="block text-xs font-medium text-gray-500 mb-1">New Production Start Date</label>
            <input type="date" value={newStart} min={today}
              onChange={(e) => setNewStart(e.target.value)} className={inputCls} />
          </div>

          {checking && (
            <p className="text-xs text-gray-400 animate-pulse py-1">Agent checking machine availability…</p>
          )}
          {agent && (
            <div className={`rounded-lg px-4 py-3 text-sm ${SEVERITY_CLS[agent.severity]}`}>
              <p>{agent.message}</p>
              {agent.impact && agent.impact.length > 0 && (
                <ul className="mt-2 space-y-1 text-xs">
                  {agent.impact.map((i, idx) => (
                    <li key={idx}>
                      <strong>{i.job_id}</strong> ({i.customer}): {fmtDate(i.current_delivery)} → {fmtDate(i.projected_delivery)}
                      <span className={`ml-2 px-2 py-0.5 rounded-full text-xs font-medium ${
                        i.risk === "At Risk"      ? "bg-red-100 text-red-800" :
                        i.risk === "Slight Delay" ? "bg-amber-100 text-amber-800" :
                        "bg-green-100 text-green-800"
                      }`}>{i.risk}</span>
                    </li>
                  ))}
                </ul>
              )}
              <p className="text-xs mt-2 opacity-60">Checked at {agent.checked_at}</p>
            </div>
          )}

          <div>
            <label className="block text-xs font-medium text-gray-500 mb-1">New Confirmed Delivery Date</label>
            <input type="date" value={newDel} min={today}
              onChange={(e) => setNewDel(e.target.value)} className={inputCls} />
            {delDiff && (
              <div className={`mt-2 rounded-lg px-3 py-2 text-xs ${SEVERITY_CLS[delDiff.sev]}`}>
                Delivery impact: <strong>{delDiff.label}</strong>
              </div>
            )}
          </div>

          <div>
            <label className="block text-xs font-medium text-gray-500 mb-1">
              Reason <span className="text-red-400">*</span>
            </label>
            <input type="text" placeholder="e.g. Urgent customer request"
              value={reason} onChange={(e) => setReason(e.target.value)} className={inputCls} />
          </div>

          {error && (
            <p className="text-xs text-red-500 bg-red-50 px-3 py-2 rounded-lg">{error}</p>
          )}
        </div>

        <div className="px-6 py-4 border-t border-gray-100 flex gap-3 justify-end">
          <button onClick={onClose}
            className="px-4 py-2 text-sm border border-gray-200 rounded-lg hover:bg-gray-50 transition-colors">
            Cancel
          </button>
          <button onClick={handleConfirm} disabled={saving}
            className="px-4 py-2 text-sm text-white rounded-lg disabled:opacity-40 transition-colors bg-[#d13e56] hover:bg-[#b8354b]">
            {saving ? "Saving…" : "Confirm Change"}
          </button>
        </div>
      </div>
    </div>
  );
}

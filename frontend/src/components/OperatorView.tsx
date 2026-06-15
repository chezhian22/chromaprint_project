import { useState, useEffect } from "react";
import { api, Job, activityApi } from "../api";
import { StatusBadge, fmt } from "./StatusBadge";
import ActivityTable from "./ActivityTable";

interface Props { user: string; }

const today = new Date().toISOString().slice(0, 10);

function safe(v: number | null | undefined) { return v ?? 0; }

type InTab = "jobs" | "activity";
type StatusFilter = "All" | "In Queue" | "Production In Progress" | "Production Hold";

const STATUS_CARD_CLS: Record<string, string> = {
  "Production In Progress": "jcard--running",
  "Production Hold":        "jcard--hold",
  "In Queue":               "jcard--queue",
};

export default function OperatorView({ user }: Props) {
  const [inTab,        setInTab]        = useState<InTab>("jobs");
  const [jobs,         setJobs]         = useState<Job[]>([]);
  const [selId,        setSelId]        = useState<string | null>(null);
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("All");
  const [loading,      setLoading]      = useState(true);
  const [saving,       setSaving]       = useState(false);
  const [error,        setError]        = useState("");
  const [success,      setSuccess]      = useState("");
  const [forms,        setForms]        = useState<Record<string, any>>({});

  useEffect(() => {
    api.getJobs().then(all => {
      const active = all.filter(j =>
        ["In Queue", "Production In Progress", "Production Hold"].includes(j.status)
      );
      setJobs(active);
      if (active.length > 0 && !selId) setSelId(active[0].id);
      setLoading(false);
    }).catch((e: any) => { setError(e.message); setLoading(false); });
  }, []);

  const selJob = jobs.find(j => j.id === selId) ?? null;

  function setField(jobId: string, field: string, value: any) {
    setForms(f => ({ ...f, [jobId]: { ...f[jobId], [field]: value } }));
  }
  function getField(jobId: string, field: string, def: any = "") {
    return forms[jobId]?.[field] ?? def;
  }

  async function handleSubmit() {
    if (!selJob) return;
    const form   = forms[selJob.id] || {};
    const status = form.status || "";
    if (!status) { setError("Please select a status."); return; }
    if (status === "Production Completed" && !form.actual_metres) {
      setError("Actual metres is required when marking Completed."); return; }
    if (status === "Production Hold" && !form.hold_reason) {
      setError("Hold reason is required."); return; }
    setSaving(true); setError(""); setSuccess("");
    try {
      await api.operatorActual(user, {
        job_id:            selJob.id,
        date:              today,
        target_metres:     selJob.metres_to_produce,
        actual_metres:     form.actual_metres ? Number(form.actual_metres) : null,
        hours_worked:      form.hours_worked  ? Number(form.hours_worked)  : null,
        status,
        prod_start_actual: form.prod_start_actual || today,
        prod_end_actual:   status === "Production Completed" ? (form.prod_end_actual || today) : null,
        hold_reason:       form.hold_reason || null,
        note:              form.note || null,
      });
      setSuccess(`${selJob.id} updated to "${status}"`);
      const all = await api.getJobs();
      const active = all.filter(j =>
        ["In Queue", "Production In Progress", "Production Hold"].includes(j.status)
      );
      setJobs(active);
      if (!active.find(j => j.id === selId)) setSelId(active[0]?.id ?? null);
    } catch (e: any) {
      setError(e.message);
    } finally { setSaving(false); }
  }

  const totalTarget = jobs.reduce((s, j) => s + safe(j.metres_to_produce), 0);
  const totalActual = jobs.reduce((s, j) => s + Number(getField(j.id, "actual_metres", 0)), 0);

  return (
    <div>
      {/* Metrics */}

      {/* Tabs */}
      <div className="view-tabs">
        <div className="view-tabs-left">
          {([
            { id: "jobs",     label: "Today's Job Cards" },
            { id: "activity", label: "My Production Activity" },
          ] as { id: InTab; label: string }[]).map(t => (
            <button key={t.id} onClick={() => setInTab(t.id)}
              className={`view-tab-btn${inTab === t.id ? " active" : ""}`}>
              {t.label}
              {t.id === "jobs" && jobs.length > 0 && (
                <span className="view-tab-count">{jobs.length}</span>
              )}
            </button>
          ))}
        </div>
        {totalTarget > 0 && inTab === "jobs" && (
        <div className="view-metrics">
          {[
            { label: "Target",      val: `${totalTarget.toFixed(0)} m`, cls: "vmc-brand" },
            { label: "Actual",      val: `${totalActual.toFixed(0)} m`, cls: "vmc-green" },
            { label: "Outstanding", val: `${Math.max(0, totalTarget - totalActual).toFixed(0)} m`, cls: "vmc-gray" },
          ].map(c => (
            <div key={c.label} className="view-metric-chip">
              <p className="vmc-label">{c.label}</p>
              <p className={`vmc-value ${c.cls}`}>{c.val}</p>
            </div>
          ))}
        </div>
      )}
      </div>

      {/* Tab 1: Today's Job Cards */}
      {inTab === "jobs" && (
        <>
          {error   && <div className="alert-error">{error}</div>}
          {success && <div className="alert-success">✅ {success}</div>}
          {loading && <p className="loading-state animate-pulse">Loading...</p>}

          {!loading && jobs.length === 0 && (
            <div className="form-empty-state">
              <p className="form-empty-text">No active jobs right now.</p>
            </div>
          )}

          {!loading && jobs.length > 0 && (
            <div className="view-body">

              {/* Left: job list */}
              <div className="left-panel">
                <div className="filter-chips">
                  {(["All", "In Queue", "Production In Progress", "Production Hold"] as StatusFilter[]).map(s => {
                    const count = s === "All" ? jobs.length : jobs.filter(j => j.status === s).length;
                    const isActive = statusFilter === s;
                    return (
                      <button key={s} onClick={() => setStatusFilter(s)}
                        className={`filter-chip${isActive ? " active" : ""}`}>
                        {s === "All" ? "All" : s === "In Queue" ? "Queue" : s === "Production In Progress" ? "In Progress" : "On Hold"}
                        <span className="filter-chip-count">({count})</span>
                      </button>
                    );
                  })}
                </div>

                <div className="job-scroll">
                  {jobs.filter(j => statusFilter === "All" || j.status === statusFilter).map(j => {
                    const isSel   = j.id === selId;
                    const accent  = STATUS_CARD_CLS[j.status] ?? "jcard--queue";
                    return (
                      <button key={j.id}
                        onClick={() => { setSelId(j.id); setError(""); setSuccess(""); }}
                        className={`jcard ${accent}${isSel ? " selected" : ""}`}>
                        <div className="jcard-head">
                          <span className="jcard-id">{j.id}</span>
                          <span className="jcard-po-tag">{j.po_no}</span>
                        </div>
                        <p className="jcard-sub">{j.customer} · {j.machine_name}</p>
                      </button>
                    );
                  })}
                  {jobs.filter(j => statusFilter === "All" || j.status === statusFilter).length === 0 && (
                    <p className="jcard-no-results">No jobs match this filter.</p>
                  )}
                </div>
              </div>

              {/* Right: update form */}
              <div className="right-panel">
                {!selJob ? (
                  <div className="form-empty-state">
                    <p className="form-empty-text">Select a job on the left to update</p>
                  </div>
                ) : (
                  <div className="form-card">
                    <div className="form-card-head">
                      <div className="form-card-info">
                        <div className="form-card-id-row">
                          <span className="form-card-id">{selJob.id}</span>
                          <StatusBadge label={selJob.status} />
                        </div>
                        <p className="form-card-customer">{selJob.customer} — {selJob.machine_name}</p>
                        <p className="form-card-dates">
                          Planned: {fmt(selJob.timeline?.production_start)} &nbsp;|&nbsp; Delivery: {fmt(selJob.timeline?.confirmed_date)}
                        </p>
                      </div>
                      <div className="form-card-stat">
                        <p className="form-card-stat-label">Target</p>
                        <p className="form-card-stat-value">{safe(selJob.metres_to_produce).toFixed(0)} m</p>
                        <p className="form-card-stat-sub">{safe(selJob.total_qty).toLocaleString()} pcs</p>
                      </div>
                    </div>

                    <div className="form-grid-3">
                      <div className="form-field">
                        <label className="form-label">Actual Metres Produced</label>
                        <input type="number" className="form-input"
                          placeholder={`Target: ${safe(selJob.metres_to_produce).toFixed(0)}m`}
                          value={getField(selJob.id, "actual_metres")}
                          onChange={e => setField(selJob.id, "actual_metres", e.target.value)} />
                      </div>
                      <div className="form-field">
                        <label className="form-label">Hours Worked Today</label>
                        <input type="number" min={1} max={12} step={0.5} className="form-input"
                          placeholder="e.g. 8"
                          value={getField(selJob.id, "hours_worked")}
                          onChange={e => setField(selJob.id, "hours_worked", e.target.value)} />
                      </div>
                      <div className="form-field">
                        <label className="form-label">Production Start Date</label>
                        <input type="date" className="form-input"
                          value={getField(selJob.id, "prod_start_actual", today)}
                          onChange={e => setField(selJob.id, "prod_start_actual", e.target.value)} />
                      </div>
                    </div>

                    {getField(selJob.id, "actual_metres") && getField(selJob.id, "hours_worked") && (() => {
                      const actual      = Number(getField(selJob.id, "actual_metres"));
                      const hours       = Number(getField(selJob.id, "hours_worked"));
                      const stdPerHour  = safe(selJob.metres_to_produce) / (safe(selJob.production_days) * 8);
                      const maxPossible = stdPerHour * hours;
                      const efficiency  = maxPossible > 0 ? Math.min(Math.round((actual / maxPossible) * 100), 100) : 0;
                      const achievement = safe(selJob.metres_to_produce) > 0
                        ? Math.round((actual / safe(selJob.metres_to_produce)) * 100) : 0;
                      const effCls = efficiency >= 90 ? "eff-green" : efficiency >= 70 ? "eff-amber" : "eff-red";
                      return (
                        <div className="efficiency-panel">
                          {[
                            { label: "Achievement", val: `${achievement}%`, cls: achievement >= 90 ? "eff-green" : "eff-amber" },
                            { label: "Efficiency",  val: `${efficiency}%`,  cls: effCls },
                            { label: "Actual Rate", val: `${(actual / hours).toFixed(0)} m/hr`, cls: "eff-brand" },
                            { label: "Outstanding", val: `${Math.max(0, safe(selJob.metres_to_produce) - actual).toFixed(0)} m`, cls: "eff-gray" },
                          ].map(c => (
                            <div key={c.label} className="eff-item">
                              <p className="eff-label">{c.label}</p>
                              <p className={`eff-value ${c.cls}`}>{c.val}</p>
                            </div>
                          ))}
                        </div>
                      );
                    })()}

                    <div style={{ marginBottom: "0.6rem" }}>
                      <label className="form-label">Status <span className="req">*</span></label>
                      <div className="status-buttons">
                        {["Production In Progress", "Production Hold", "Production Completed"].map(s => {
                          const cur = getField(selJob.id, "status");
                          let activeCls = "";
                          if (cur === s) {
                            activeCls = s === "Production Hold" ? "active-hold"
                              : s === "Production Completed" ? "active-comp"
                              : "active-pip";
                          }
                          return (
                            <button key={s} onClick={() => setField(selJob.id, "status", s)}
                              className={`status-btn${activeCls ? ` ${activeCls}` : ""}`}>
                              {s}
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    {getField(selJob.id, "status") === "Production Completed" && (
                      <div style={{ marginBottom: "0.6rem" }}>
                        <label className="form-label">Production End Date <span className="req">*</span></label>
                        <input type="date" className="form-input"
                          value={getField(selJob.id, "prod_end_actual", today)}
                          onChange={e => setField(selJob.id, "prod_end_actual", e.target.value)} />
                      </div>
                    )}

                    {getField(selJob.id, "status") === "Production Hold" && (
                      <div style={{ marginBottom: "0.6rem" }}>
                        <label className="form-label">Hold Reason <span className="req">*</span></label>
                        <input type="text" className="form-input"
                          placeholder="e.g. Machine breakdown, material shortage"
                          value={getField(selJob.id, "hold_reason")}
                          onChange={e => setField(selJob.id, "hold_reason", e.target.value)} />
                      </div>
                    )}

                    <div style={{ marginBottom: "0.6rem" }}>
                      <label className="form-label">Note (optional)</label>
                      <input type="text" className="form-input"
                        placeholder="Any observation"
                        value={getField(selJob.id, "note")}
                        onChange={e => setField(selJob.id, "note", e.target.value)} />
                    </div>

                    <button onClick={handleSubmit} disabled={saving} className="btn-primary">
                      {saving ? "Saving..." : "Submit Update"}
                    </button>
                  </div>
                )}
              </div>
            </div>
          )}
        </>
      )}

      {/* Tab 2: Activity */}
      {inTab === "activity" && (
        <ActivityTable
          title="My Production Activity"
          fetchFn={(period) => activityApi.operator(user, period)}
          summaryKeys={[
            { key: "total_jobs",     label: "Jobs" },
            { key: "total_target",   label: "Target (m)",     format: v => `${v?.toFixed(0)} m` },
            { key: "total_actual",   label: "Actual (m)",     format: v => `${v?.toFixed(0)} m` },
            { key: "total_hours",    label: "Hours Worked",   format: v => `${v?.toFixed(1)} hrs` },
            { key: "avg_efficiency", label: "Avg Efficiency", format: v => `${v}%` },
            { key: "achievement_pct",label: "Achievement",    format: v => `${v}%` },
          ]}
          columns={[
            { key: "date",           label: "Date",        format: v => { const [y,m,d] = (v||"").split("-"); return `${d}/${m}/${y}`; } },
            { key: "job_id",         label: "Job Card" },
            { key: "customer",       label: "Customer" },
            { key: "machine_name",   label: "Machine" },
            { key: "target_metres",  label: "Target (m)",  format: v => v?.toFixed(0) ?? "—" },
            { key: "actual_metres",  label: "Actual (m)",  format: v => v?.toFixed(0) ?? "—" },
            { key: "hours_worked",   label: "Hrs Worked",  format: v => v ? `${v}h` : "—" },
            { key: "efficiency_pct", label: "Efficiency",  format: v => v ? `${v}%` : "—" },
            { key: "achievement_pct",label: "Achievement", format: v => v ? `${v}%` : "—" },
            { key: "status",         label: "Status" },
          ]}
          colorKey="efficiency_pct"
        />
      )}
    </div>
  );
}

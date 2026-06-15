import { useState, useEffect } from "react";
import { api, Job, activityApi } from "../api";
import { StatusBadge, fmt } from "./StatusBadge";
import ActivityTable from "./ActivityTable";

interface Props { user: string; }

const today = new Date().toISOString().slice(0, 10);

function safe(v: number | null | undefined) { return v ?? 0; }

type InTab       = "jobs" | "activity";
type StatusFilter = "All" | "Production Completed" | "QC In Progress";

const STATUS_CARD_CLS: Record<string, string> = {
  "Production Completed": "jcard--prodcomp",
  "QC In Progress":       "jcard--qcip",
};

export default function QCView({ user }: Props) {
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
      const active = all.filter(j => ["Production Completed", "QC In Progress"].includes(j.status));
      setJobs(active);
      if (active.length > 0 && !selId) setSelId(active[0].id);
      setLoading(false);
    }).catch((e: any) => { setError(e.message); setLoading(false); });
  }, []);

  const selJob = jobs.find(j => j.id === selId) ?? null;

  function setField(id: string, f: string, v: any) { setForms(x => ({ ...x, [id]: { ...x[id], [f]: v } })); }
  function getField(id: string, f: string, def: any = "") { return forms[id]?.[f] ?? def; }

  async function handleSubmit(action: "start" | "complete") {
    if (!selJob) return;
    setSaving(true); setError(""); setSuccess("");
    try {
      if (action === "start") {
        await api.qcUpdate(user, {
          job_id:        selJob.id,
          qc_start_date: getField(selJob.id, "qc_start_date", today),
          note:          getField(selJob.id, "note"),
        });
        setSuccess(`${selJob.id} — QC started`);
      } else {
        const passed = getField(selJob.id, "qa_passed", null);
        if (passed === null) { setError("Please select QA passed or failed."); setSaving(false); return; }
        if (!getField(selJob.id, "labels_passed")) { setError("Labels passed is required."); setSaving(false); return; }
        await api.qcUpdate(user, {
          job_id:           selJob.id,
          qc_end_date:      getField(selJob.id, "qc_end_date", today),
          qa_passed:        passed,
          labels_passed:    Number(getField(selJob.id, "labels_passed", 0)),
          labels_rejected:  Number(getField(selJob.id, "labels_rejected", 0)),
          rejection_reason: getField(selJob.id, "rejection_reason"),
          reprint_required: getField(selJob.id, "reprint_required", false),
          note:             getField(selJob.id, "note"),
        });
        setSuccess(`${selJob.id} — QC completed`);
      }
      const all = await api.getJobs();
      const active = all.filter(j => ["Production Completed", "QC In Progress"].includes(j.status));
      setJobs(active);
      if (!active.find(j => j.id === selId)) setSelId(active[0]?.id ?? null);
    } catch (e: any) { setError(e.message); }
    finally { setSaving(false); }
  }

  const filteredJobs = jobs.filter(j => statusFilter === "All" || j.status === statusFilter);

  return (
    <div>
      {/* Tabs + inline summary */}
      <div className="view-tabs">
        <div className="view-tabs-left">
          {([
            { id: "jobs",     label: "Pending QC" },
            { id: "activity", label: "QC Activity" },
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

        {inTab === "jobs" && jobs.length > 0 && (
          <div className="view-tab-counts">
            <span className="vtc-date">{fmt(today)}</span>
            <span className="vtc-sep">|</span>
            <span className="vtc-amber">{jobs.filter(j => j.status === "Production Completed").length} Pending</span>
            <span className="vtc-purple">{jobs.filter(j => j.status === "QC In Progress").length} In Progress</span>
          </div>
        )}
      </div>

      {/* Tab 1: Pending QC */}
      {inTab === "jobs" && (
        <>
          {error   && <div className="alert-error">{error}</div>}
          {success && <div className="alert-success">✅ {success}</div>}
          {loading && <p className="loading-state animate-pulse">Loading...</p>}

          {!loading && jobs.length === 0 && (
            <div className="form-empty-state">
              <p className="form-empty-text">No jobs pending QC right now.</p>
            </div>
          )}

          {!loading && jobs.length > 0 && (
            <div className="view-body">

              {/* Left: job list */}
              <div className="left-panel">
                <div className="filter-chips">
                  {(["All", "Production Completed", "QC In Progress"] as StatusFilter[]).map(s => {
                    const count = s === "All" ? jobs.length : jobs.filter(j => j.status === s).length;
                    const isActive = statusFilter === s;
                    return (
                      <button key={s} onClick={() => setStatusFilter(s)}
                        className={`filter-chip${isActive ? " active" : ""}`}>
                        {s === "All" ? "All" : s === "Production Completed" ? "Prod. Completed" : "QC In Progress"}
                        <span className="filter-chip-count">({count})</span>
                      </button>
                    );
                  })}
                </div>

                <div className="job-scroll">
                  {filteredJobs.map(j => {
                    const isSel  = j.id === selId;
                    const accent = STATUS_CARD_CLS[j.status] ?? "jcard--queue";
                    return (
                      <button key={j.id}
                        onClick={() => { setSelId(j.id); setError(""); setSuccess(""); }}
                        className={`jcard ${accent}${isSel ? " selected" : ""}`}>
                        <div className="jcard-head">
                          <span className="jcard-id">{j.id}</span>
                          <StatusBadge label={j.status} />
                        </div>
                        <p className="jcard-customer">{j.customer}</p>
                      </button>
                    );
                  })}
                  {filteredJobs.length === 0 && (
                    <p className="jcard-no-results">No jobs match this filter.</p>
                  )}
                </div>
              </div>

              {/* Right: QC form */}
              <div className="right-panel">
                {!selJob ? (
                  <div className="form-empty-state">
                    <p className="form-empty-text">Select a job on the left to begin QC</p>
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
                          Prod ended: {fmt(selJob.timeline?.prod_end_actual)} &nbsp;|&nbsp; Delivery: {fmt(selJob.timeline?.confirmed_date)}
                        </p>
                      </div>
                      <div className="form-card-stat">
                        <p className="form-card-stat-label">Total Labels</p>
                        <p className="form-card-stat-value">{safe(selJob.total_qty).toLocaleString()}</p>
                        <p className="form-card-stat-sub">{safe(selJob.order_qty).toLocaleString()} ordered</p>
                      </div>
                    </div>

                    {/* Production Completed → Start QC */}
                    {selJob.status === "Production Completed" && (
                      <>
                        <div className="form-grid-2">
                          <div className="form-field">
                            <label className="form-label">QC Start Date <span className="req">*</span></label>
                            <input type="date" className="form-input"
                              value={getField(selJob.id, "qc_start_date", today)}
                              onChange={e => setField(selJob.id, "qc_start_date", e.target.value)} />
                          </div>
                          <div className="form-field">
                            <label className="form-label">Note</label>
                            <input type="text" className="form-input"
                              placeholder="Optional observation"
                              value={getField(selJob.id, "note")}
                              onChange={e => setField(selJob.id, "note", e.target.value)} />
                          </div>
                        </div>
                        <button onClick={() => handleSubmit("start")} disabled={saving}
                          style={{ width: "100%", padding: "0.5rem", background: "#f59e0b", color: "#fff", borderRadius: "0.5rem", fontSize: "0.8rem", fontWeight: 600, border: "none", cursor: "pointer", opacity: saving ? 0.4 : 1 }}>
                          {saving ? "Saving..." : "Start QC"}
                        </button>
                      </>
                    )}

                    {/* QC In Progress → Complete QC */}
                    {selJob.status === "QC In Progress" && (
                      <>
                        <div className="qc-start-banner">
                          QC started: {fmt(selJob.timeline?.qc_start_date)} by {selJob.timeline?.qc_confirmed_by || "—"}
                        </div>

                        <div className="form-grid-2">
                          <div className="form-field">
                            <label className="form-label">QC End Date <span className="req">*</span></label>
                            <input type="date" className="form-input"
                              value={getField(selJob.id, "qc_end_date", today)}
                              onChange={e => setField(selJob.id, "qc_end_date", e.target.value)} />
                          </div>
                          <div className="form-field">
                            <label className="form-label">QA Result <span className="req">*</span></label>
                            <div className="qa-buttons">
                              {[true, false].map(v => (
                                <button key={String(v)} onClick={() => setField(selJob.id, "qa_passed", v)}
                                  className={`qa-btn${getField(selJob.id, "qa_passed") === v ? (v ? " active-pass" : " active-fail") : ""}`}>
                                  {v ? "✅ Passed" : "❌ Failed"}
                                </button>
                              ))}
                            </div>
                          </div>
                        </div>

                        <div className="form-grid-2">
                          <div className="form-field">
                            <label className="form-label">Labels Passed <span className="req">*</span></label>
                            <input type="number" className="form-input"
                              placeholder={`Max: ${safe(selJob.total_qty)}`}
                              value={getField(selJob.id, "labels_passed")}
                              onChange={e => setField(selJob.id, "labels_passed", e.target.value)} />
                          </div>
                          <div className="form-field">
                            <label className="form-label">Labels Rejected</label>
                            <input type="number" className="form-input"
                              value={getField(selJob.id, "labels_rejected")}
                              onChange={e => setField(selJob.id, "labels_rejected", e.target.value)} />
                          </div>
                        </div>

                        {Number(getField(selJob.id, "labels_rejected")) > 0 && (
                          <div style={{ marginBottom: "0.6rem" }}>
                            <label className="form-label">Rejection Reason</label>
                            <input type="text" className="form-input"
                              placeholder="e.g. Colour mismatch, print defect"
                              value={getField(selJob.id, "rejection_reason")}
                              onChange={e => setField(selJob.id, "rejection_reason", e.target.value)} />
                          </div>
                        )}

                        <div className="qc-reprint-row">
                          <input type="checkbox" id="rp-sel"
                            checked={getField(selJob.id, "reprint_required", false)}
                            onChange={e => setField(selJob.id, "reprint_required", e.target.checked)}
                            style={{ accentColor: "#d13e56" }} />
                          <label htmlFor="rp-sel" className="qc-reprint-label">Re-print required</label>
                        </div>

                        <div style={{ marginBottom: "0.6rem" }}>
                          <label className="form-label">Note</label>
                          <input type="text" className="form-input"
                            placeholder="Any observation"
                            value={getField(selJob.id, "note")}
                            onChange={e => setField(selJob.id, "note", e.target.value)} />
                        </div>

                        <button onClick={() => handleSubmit("complete")} disabled={saving} className="btn-primary">
                          {saving ? "Saving..." : "Complete QC"}
                        </button>
                      </>
                    )}
                  </div>
                )}
              </div>
            </div>
          )}
        </>
      )}

      {/* Tab 2: QC Activity */}
      {inTab === "activity" && (
        <ActivityTable
          title="QC Activity History"
          fetchFn={(period) => activityApi.qc(period)}
          summaryKeys={[
            { key: "total_jobs",     label: "Jobs Checked" },
            { key: "total_passed",   label: "Labels Passed",   format: v => v?.toLocaleString() ?? "0" },
            { key: "total_rejected", label: "Labels Rejected", format: v => v?.toLocaleString() ?? "0" },
            { key: "rejection_rate", label: "Rejection Rate",  format: v => `${v}%` },
          ]}
          columns={[
            { key: "job_id",          label: "Job Card" },
            { key: "customer",        label: "Customer" },
            { key: "qc_start_date",   label: "QC Start",  format: v => { const [y,m,d]=(v||"").split("-"); return d?`${d}/${m}/${y}`:v||"—"; } },
            { key: "qc_end_date",     label: "QC End",    format: v => { const [y,m,d]=(v||"").split("-"); return d?`${d}/${m}/${y}`:v||"—"; } },
            { key: "qa_passed",       label: "QA Result", format: v => v === true ? "✅ Passed" : v === false ? "❌ Failed" : "—" },
            { key: "labels_passed",   label: "Passed",    format: v => v?.toLocaleString() ?? "—" },
            { key: "labels_rejected", label: "Rejected",  format: v => v?.toLocaleString() ?? "—" },
            { key: "rejection_reason",label: "Reason" },
            { key: "qc_by",           label: "Done By" },
          ]}
        />
      )}
    </div>
  );
}

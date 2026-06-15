import { useState, useEffect } from "react";
import { api, Job, activityApi } from "../api";
import { StatusBadge, fmt } from "./StatusBadge";
import ActivityTable from "./ActivityTable";

interface Props { user: string; }

const today = new Date().toISOString().slice(0, 10);

function safe(v: number | null | undefined) { return v ?? 0; }

type InTab = "jobs" | "activity";

export default function DispatchView({ user }: Props) {
  const [inTab,   setInTab]   = useState<InTab>("jobs");
  const [jobs,    setJobs]    = useState<Job[]>([]);
  const [selId,   setSelId]   = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving,  setSaving]  = useState(false);
  const [error,   setError]   = useState("");
  const [success, setSuccess] = useState("");
  const [forms,   setForms]   = useState<Record<string, any>>({});

  useEffect(() => {
    api.getJobs().then(all => {
      const active = all.filter(j => j.status === "QC Completed");
      setJobs(active);
      if (active.length > 0) setSelId(active[0].id);
      setLoading(false);
    }).catch((e: any) => { setError(e.message); setLoading(false); });
  }, []);

  const selJob = jobs.find(j => j.id === selId) ?? null;

  function setField(id: string, f: string, v: any) { setForms(x => ({ ...x, [id]: { ...x[id], [f]: v } })); }
  function getField(id: string, f: string, def: any = "") { return forms[id]?.[f] ?? def; }

  async function handleSubmit() {
    if (!selJob) return;
    const form = forms[selJob.id] || {};
    if (!form.courier_name) { setError("Courier name is required."); return; }
    if (!form.tracking_no)  { setError("Tracking number is required."); return; }
    setSaving(true); setError(""); setSuccess("");
    try {
      await api.dispatchUpdate(user, {
        job_id:        selJob.id,
        dispatch_date: form.dispatch_date || today,
        courier_name:  form.courier_name,
        tracking_no:   form.tracking_no,
        box_count:     Number(form.box_count  || 0),
        weight_kg:     Number(form.weight_kg  || 0),
        note:          form.note || null,
      });
      setSuccess(`${selJob.id} marked as Dispatched`);
      const all = await api.getJobs();
      const active = all.filter(j => j.status === "QC Completed");
      setJobs(active);
      if (!active.find(j => j.id === selId)) setSelId(active[0]?.id ?? null);
    } catch (e: any) { setError(e.message); }
    finally { setSaving(false); }
  }

  return (
    <div>
      {/* Tabs + inline summary */}
      <div className="view-tabs">
        <div className="view-tabs-left">
          {([
            { id: "jobs",     label: "Ready to Dispatch" },
            { id: "activity", label: "Dispatch Activity"  },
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
          <div className="view-tab-summary">
            <span className="vts-date">{fmt(today)}</span>
            <span className="vts-sep">|</span>
            <span className="vts-pending" style={{ color: "#047857" }}>{jobs.length} ready to dispatch</span>
          </div>
        )}
      </div>

      {/* Tab 1: Ready to Dispatch */}
      {inTab === "jobs" && (
        <>
          {error   && <div className="alert-error">{error}</div>}
          {success && <div className="alert-success">✅ {success}</div>}
          {loading && <p className="loading-state animate-pulse">Loading...</p>}

          {!loading && jobs.length === 0 && (
            <div className="form-empty-state">
              <p className="form-empty-text">No jobs ready for dispatch right now.</p>
            </div>
          )}

          {!loading && jobs.length > 0 && (
            <div className="view-body">

              {/* Left: job list */}
              <div className="left-panel">
                <p className="left-panel-title">QC Completed ({jobs.length})</p>
                <div className="job-scroll">
                  {jobs.map(j => {
                    const isSel = j.id === selId;
                    return (
                      <button key={j.id}
                        onClick={() => { setSelId(j.id); setError(""); setSuccess(""); }}
                        className={`jcard jcard--qccomp${isSel ? " selected" : ""}`}>
                        <div className="jcard-head">
                          <span className="jcard-id">{j.id}</span>
                          <StatusBadge label={j.status} />
                        </div>
                        <p className="jcard-customer">{j.customer}</p>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Right: dispatch form */}
              <div className="right-panel">
                {!selJob ? (
                  <div className="form-empty-state">
                    <p className="form-empty-text">Select a job on the left to dispatch</p>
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
                          QC completed: {fmt(selJob.timeline?.qc_end_date)} &nbsp;|&nbsp; Delivery: {fmt(selJob.timeline?.confirmed_date)}
                        </p>
                      </div>
                      <div className="form-card-stat">
                        <p className="form-card-stat-label">Labels to Dispatch</p>
                        <p className="form-card-stat-value">{safe(selJob.qc?.labels_passed).toLocaleString()}</p>
                        <p className="form-card-stat-green">QC ✅ Passed</p>
                      </div>
                    </div>

                    <div className="dispatch-qc-banner">
                      QC by {selJob.timeline?.qc_confirmed_by || "—"} — Passed: {safe(selJob.qc?.labels_passed).toLocaleString()} | Rejected: {safe(selJob.qc?.labels_rejected).toLocaleString()}
                    </div>

                    <div className="form-grid-2">
                      <div className="form-field">
                        <label className="form-label">Dispatch Date <span className="req">*</span></label>
                        <input type="date" className="form-input"
                          value={getField(selJob.id, "dispatch_date", today)}
                          onChange={e => setField(selJob.id, "dispatch_date", e.target.value)} />
                      </div>
                      <div className="form-field">
                        <label className="form-label">Courier Name <span className="req">*</span></label>
                        <input type="text" className="form-input"
                          placeholder="e.g. Blue Dart, DTDC, FedEx"
                          value={getField(selJob.id, "courier_name")}
                          onChange={e => setField(selJob.id, "courier_name", e.target.value)} />
                      </div>
                      <div className="form-field">
                        <label className="form-label">Tracking Number <span className="req">*</span></label>
                        <input type="text" className="form-input"
                          value={getField(selJob.id, "tracking_no")}
                          onChange={e => setField(selJob.id, "tracking_no", e.target.value)} />
                      </div>
                      <div className="form-field">
                        <label className="form-label">Number of Boxes</label>
                        <input type="number" className="form-input"
                          value={getField(selJob.id, "box_count")}
                          onChange={e => setField(selJob.id, "box_count", e.target.value)} />
                      </div>
                      <div className="form-field">
                        <label className="form-label">Total Weight (kg)</label>
                        <input type="number" className="form-input"
                          value={getField(selJob.id, "weight_kg")}
                          onChange={e => setField(selJob.id, "weight_kg", e.target.value)} />
                      </div>
                      <div className="form-field">
                        <label className="form-label">Note</label>
                        <input type="text" className="form-input"
                          placeholder="Optional note"
                          value={getField(selJob.id, "note")}
                          onChange={e => setField(selJob.id, "note", e.target.value)} />
                      </div>
                    </div>

                    <button onClick={handleSubmit} disabled={saving} className="btn-primary">
                      {saving ? "Saving..." : "Confirm Dispatch"}
                    </button>
                  </div>
                )}
              </div>
            </div>
          )}
        </>
      )}

      {/* Tab 2: Dispatch Activity */}
      {inTab === "activity" && (
        <ActivityTable
          title="Dispatch Activity History"
          fetchFn={(period) => activityApi.dispatch(period)}
          summaryKeys={[
            { key: "total_dispatched", label: "Jobs Dispatched" },
            { key: "total_boxes",      label: "Total Boxes" },
            { key: "total_weight",     label: "Total Weight", format: v => `${v} kg` },
          ]}
          columns={[
            { key: "job_id",        label: "Job Card" },
            { key: "customer",      label: "Customer" },
            { key: "dispatch_date", label: "Dispatch Date", format: v => { const [y,m,d]=(v||"").split("-"); return d?`${d}/${m}/${y}`:v||"—"; } },
            { key: "courier_name",  label: "Courier" },
            { key: "tracking_no",   label: "Tracking No" },
            { key: "box_count",     label: "Boxes" },
            { key: "weight_kg",     label: "Weight (kg)" },
            { key: "dispatched_by", label: "Dispatched By" },
          ]}
        />
      )}
    </div>
  );
}

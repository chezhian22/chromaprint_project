import { useState, useEffect } from "react";
import { api, Job, activityApi } from "../api";
import { StatusBadge, fmt } from "./StatusBadge";
import ActivityTable from "./ActivityTable";

interface Props { user: string; }

const today = new Date().toISOString().slice(0, 10);

function safe(v: number | null | undefined) { return v ?? 0; }

type InTab = "jobs" | "activity";

export default function SalesView({ user }: Props) {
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
      const active = all.filter(j => j.status === "Dispatched");
      setJobs(active);
      if (active.length > 0) setSelId(active[0].id);
      setLoading(false);
    }).catch((e: any) => { setError(e.message); setLoading(false); });
  }, []);

  const selJob = jobs.find(j => j.id === selId) ?? null;

  function setField(id: string, f: string, v: any) { setForms(x => ({ ...x, [id]: { ...x[id], [f]: v } })); }
  function getField(id: string, f: string, def: any = "") { return forms[id]?.[f] ?? def; }

  async function handleClose() {
    if (!selJob) return;
    const form = forms[selJob.id] || {};
    if (!form.invoice_no)   { setError("Invoice number is required."); return; }
    if (!form.payment_date) { setError("Payment date is required.");   return; }
    setSaving(true); setError(""); setSuccess("");
    try {
      await api.closeJob(user, {
        job_id:            selJob.id,
        payment_confirmed: true,
        invoice_no:        form.invoice_no,
        payment_date:      form.payment_date || today,
        closing_note:      form.closing_note || null,
      });
      setSuccess(`${selJob.id} closed successfully`);
      const all = await api.getJobs();
      const active = all.filter(j => j.status === "Dispatched");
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
            { id: "jobs",     label: "Pending Closure" },
            { id: "activity", label: "Sales Activity"  },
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
            <span className="vts-pending" style={{ color: "#d13e56" }}>{jobs.length} pending closure</span>
          </div>
        )}
      </div>

      {/* Tab 1: Pending Closure */}
      {inTab === "jobs" && (
        <>
          {error   && <div className="alert-error">{error}</div>}
          {success && <div className="alert-success">✅ {success}</div>}
          {loading && <p className="loading-state animate-pulse">Loading...</p>}

          {!loading && jobs.length === 0 && (
            <div className="form-empty-state">
              <p className="form-empty-text">No dispatched jobs pending closure.</p>
            </div>
          )}

          {!loading && jobs.length > 0 && (
            <div className="view-body">

              {/* Left: job list */}
              <div className="left-panel">
                <p className="left-panel-title">Dispatched ({jobs.length})</p>
                <div className="job-scroll">
                  {jobs.map(j => {
                    const isSel = j.id === selId;
                    return (
                      <button key={j.id}
                        onClick={() => { setSelId(j.id); setError(""); setSuccess(""); }}
                        className={`jcard jcard--dispatched${isSel ? " selected" : ""}`}>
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

              {/* Right: closure form */}
              <div className="right-panel">
                {!selJob ? (
                  <div className="form-empty-state">
                    <p className="form-empty-text">Select a job on the left to close</p>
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
                          Dispatched: {fmt(selJob.timeline?.dispatch_date)} &nbsp;|&nbsp; Expected: {fmt(selJob.timeline?.confirmed_date)}
                        </p>
                      </div>
                      <div className="form-card-stat">
                        <p className="form-card-stat-label">Labels Delivered</p>
                        <p className="form-card-stat-value">{safe(selJob.qc?.labels_passed).toLocaleString()}</p>
                        <p className="form-card-stat-sub">of {safe(selJob.order_qty).toLocaleString()} ordered</p>
                      </div>
                    </div>

                    {/* Pre-closure checklist */}
                    <div className="closure-checklist">
                      <p className="checklist-title">Pre-Closure Checklist</p>
                      <div className="checklist-items">
                        {[
                          { label: "Production completed", val: fmt(selJob.timeline?.prod_end_actual),                                      ok: !!selJob.timeline?.prod_end_actual },
                          { label: "QC passed",            val: fmt(selJob.timeline?.qc_end_date),                                          ok: selJob.qc?.qa_passed === true },
                          { label: "Dispatched via",       val: `${selJob.dispatch?.courier_name} — ${selJob.dispatch?.tracking_no}`,        ok: !!selJob.timeline?.dispatch_date },
                          { label: "Dispatch date",        val: fmt(selJob.timeline?.dispatch_date),                                         ok: !!selJob.timeline?.dispatch_date },
                        ].map(item => (
                          <div key={item.label} className="checklist-row">
                            <span className="checklist-item-label">{item.label}</span>
                            <span className={item.ok ? "checklist-ok" : "checklist-missing"}>
                              {item.ok ? `✅ ${item.val}` : "—"}
                            </span>
                          </div>
                        ))}
                        <div className="checklist-row">
                          <span className="checklist-item-label">Payment confirmed</span>
                          <span className="checklist-pending">⏳ Pending — enter below</span>
                        </div>
                      </div>
                    </div>

                    <div className="form-grid-2">
                      <div className="form-field">
                        <label className="form-label">Invoice Number <span className="req">*</span></label>
                        <input type="text" className="form-input"
                          placeholder="e.g. INV-2026-0101"
                          value={getField(selJob.id, "invoice_no")}
                          onChange={e => setField(selJob.id, "invoice_no", e.target.value)} />
                      </div>
                      <div className="form-field">
                        <label className="form-label">Payment Received Date <span className="req">*</span></label>
                        <input type="date" className="form-input"
                          value={getField(selJob.id, "payment_date", today)}
                          onChange={e => setField(selJob.id, "payment_date", e.target.value)} />
                      </div>
                      <div className="form-field form-col-2">
                        <label className="form-label">Closing Note</label>
                        <input type="text" className="form-input"
                          placeholder="Any remarks for closure"
                          value={getField(selJob.id, "closing_note")}
                          onChange={e => setField(selJob.id, "closing_note", e.target.value)} />
                      </div>
                    </div>

                    <button onClick={handleClose} disabled={saving} className="btn-primary">
                      {saving ? "Closing..." : "✅ Confirm Payment & Close Job Card"}
                    </button>
                  </div>
                )}
              </div>
            </div>
          )}
        </>
      )}

      {/* Tab 2: Sales Activity */}
      {inTab === "activity" && (
        <ActivityTable
          title="Sales Closure History"
          fetchFn={(period) => activityApi.sales(period)}
          summaryKeys={[
            { key: "total_closed",  label: "Jobs Closed" },
            { key: "total_orders",  label: "Total Labels", format: v => v?.toLocaleString() ?? "0" },
          ]}
          columns={[
            { key: "job_id",        label: "Job Card" },
            { key: "customer",      label: "Customer" },
            { key: "invoice_no",    label: "Invoice No" },
            { key: "payment_date",  label: "Payment Date",  format: v => { const [y,m,d]=(v||"").split("-"); return d?`${d}/${m}/${y}`:v||"—"; } },
            { key: "dispatch_date", label: "Dispatch Date", format: v => { const [y,m,d]=(v||"").split("-"); return d?`${d}/${m}/${y}`:v||"—"; } },
            { key: "order_qty",     label: "Order Qty",     format: v => v?.toLocaleString() ?? "—" },
            { key: "closed_by",     label: "Closed By" },
            { key: "closing_note",  label: "Note" },
          ]}
        />
      )}
    </div>
  );
}

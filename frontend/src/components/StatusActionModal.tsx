import { useState } from "react";
import { api, Job } from "../api";
import { fmt } from "./StatusBadge";

interface Props { job: Job; user: string; onClose: () => void; onSaved: () => void; }

const inputCls = "w-full border border-gray-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-[#f0a5b0]";
const labelCls = "block text-xs font-medium text-gray-500 mb-1";
const today    = new Date().toISOString().slice(0, 10);

export default function StatusActionModal({ job, user, onClose, onSaved }: Props) {
  const [saving, setSaving] = useState(false);
  const [error,  setError]  = useState("");
  // Operator fields
  const [prodStartActual, setProdStartActual] = useState(today);
  const [prodEndActual,   setProdEndActual]   = useState(today);
  const [actualMetres,    setActualMetres]    = useState("");
  const [holdReason,      setHoldReason]      = useState("");
  const [note,            setNote]            = useState("");
  // QC fields
  const [qcStartDate,    setQcStartDate]    = useState(today);
  const [qcEndDate,      setQcEndDate]      = useState(today);
  const [labelsPassed,   setLabelsPassed]   = useState("");
  const [labelsRejected, setLabelsRejected] = useState("");
  const [rejectionReason,setRejectionReason]= useState("");
  const [qaPassed,       setQaPassed]       = useState<boolean | null>(null);
  const [reprintReq,     setReprintReq]     = useState(false);
  // Dispatch fields
  const [dispatchDate,  setDispatchDate]  = useState(today);
  const [courierName,   setCourierName]   = useState("");
  const [trackingNo,    setTrackingNo]    = useState("");
  const [boxCount,      setBoxCount]      = useState("");
  const [weightKg,      setWeightKg]      = useState("");
  // Closure fields
  const [invoiceNo,    setInvoiceNo]    = useState("");
  const [paymentDate,  setPaymentDate]  = useState(today);
  const [closingNote,  setClosingNote]  = useState("");

  const next = job.next_status;

  async function handleSave() {
    setSaving(true); setError("");
    try {
      if (next === "Production In Progress") {
        await api.operatorActual(user, {
          job_id: job.id, date: today,
          target_metres: job.metres_to_produce,
          actual_metres: actualMetres ? Number(actualMetres) : null,
          status: "Production In Progress",
          prod_start_actual: prodStartActual, note,
        });
      } else if (next === "Production Completed") {
        if (!actualMetres) { setError("Actual metres is required."); setSaving(false); return; }
        await api.operatorActual(user, {
          job_id: job.id, date: today,
          target_metres: job.metres_to_produce,
          actual_metres: Number(actualMetres),
          status: "Production Completed",
          prod_end_actual: prodEndActual, note,
        });
      } else if (next === "Production Hold") {
        if (!holdReason) { setError("Hold reason is required."); setSaving(false); return; }
        await api.operatorActual(user, {
          job_id: job.id, date: today,
          target_metres: job.metres_to_produce,
          status: "Production Hold",
          hold_reason: holdReason, note,
        });
      } else if (next === "QC In Progress") {
        await api.qcUpdate(user, { job_id: job.id, qc_start_date: qcStartDate, note });
      } else if (next === "QC Completed") {
        if (qaPassed === null) { setError("Please select QA passed or failed."); setSaving(false); return; }
        await api.qcUpdate(user, {
          job_id: job.id, qc_end_date: qcEndDate,
          qa_passed: qaPassed,
          labels_passed: Number(labelsPassed),
          labels_rejected: Number(labelsRejected),
          rejection_reason: rejectionReason,
          reprint_required: reprintReq, note,
        });
      } else if (next === "Dispatched") {
        if (!courierName || !trackingNo) { setError("Courier and tracking number are required."); setSaving(false); return; }
        await api.dispatchUpdate(user, {
          job_id: job.id, dispatch_date: dispatchDate,
          courier_name: courierName, tracking_no: trackingNo,
          box_count: Number(boxCount), weight_kg: Number(weightKg), note,
        });
      } else if (next === "Closed") {
        if (!invoiceNo || !paymentDate) { setError("Invoice number and payment date are required."); setSaving(false); return; }
        await api.closeJob(user, {
          job_id: job.id, payment_confirmed: true,
          invoice_no: invoiceNo, payment_date: paymentDate, closing_note: closingNote,
        });
      }
      onSaved(); onClose();
    } catch (e: any) {
      setError(e.message);
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4"
         style={{ background: "rgba(0,0,0,0.45)" }}
         onClick={e => e.target === e.currentTarget && onClose()}>
      <div className="bg-white rounded-2xl w-full max-w-md shadow-2xl overflow-y-auto max-h-[90vh]">
        <div className="px-6 py-4 border-b border-gray-100">
          <p className="text-xs text-gray-400 mb-0.5">Moving to → <strong className="text-[#d13e56]">{next}</strong></p>
          <h2 className="text-base font-semibold text-gray-900">{job.id}</h2>
          <p className="text-sm text-gray-500">{job.customer} — {job.machine_name}</p>
        </div>

        <div className="px-6 py-4 space-y-4">

          {/* Production In Progress */}
          {next === "Production In Progress" && (
            <>
              <div><label className={labelCls}>Production Start Date (Actual) *</label>
                <input type="date" className={inputCls} value={prodStartActual} onChange={e => setProdStartActual(e.target.value)} /></div>
              <div><label className={labelCls}>Actual Metres (if any)</label>
                <input type="number" className={inputCls} value={actualMetres} onChange={e => setActualMetres(e.target.value)} placeholder="Enter metres produced so far" /></div>
              <div><label className={labelCls}>Note</label>
                <input type="text" className={inputCls} value={note} onChange={e => setNote(e.target.value)} placeholder="Optional note" /></div>
            </>
          )}

          {/* Production Hold */}
          {next === "Production Hold" && (
            <>
              <div><label className={labelCls}>Hold Reason *</label>
                <input type="text" className={inputCls} value={holdReason} onChange={e => setHoldReason(e.target.value)} placeholder="e.g. Machine breakdown, material shortage" /></div>
              <div><label className={labelCls}>Note</label>
                <input type="text" className={inputCls} value={note} onChange={e => setNote(e.target.value)} /></div>
            </>
          )}

          {/* Production Completed */}
          {next === "Production Completed" && (
            <>
              <div><label className={labelCls}>Production End Date (Actual) *</label>
                <input type="date" className={inputCls} value={prodEndActual} onChange={e => setProdEndActual(e.target.value)} /></div>
              <div><label className={labelCls}>Actual Metres Produced *</label>
                <input type="number" className={inputCls} value={actualMetres} onChange={e => setActualMetres(e.target.value)} placeholder={`Target: ${job.metres_to_produce}m`} /></div>
              <div><label className={labelCls}>Note</label>
                <input type="text" className={inputCls} value={note} onChange={e => setNote(e.target.value)} /></div>
            </>
          )}

          {/* QC In Progress */}
          {next === "QC In Progress" && (
            <>
              <div><label className={labelCls}>QC Start Date *</label>
                <input type="date" className={inputCls} value={qcStartDate} onChange={e => setQcStartDate(e.target.value)} /></div>
              <div><label className={labelCls}>Note</label>
                <input type="text" className={inputCls} value={note} onChange={e => setNote(e.target.value)} /></div>
            </>
          )}

          {/* QC Completed */}
          {next === "QC Completed" && (
            <>
              <div><label className={labelCls}>QC End Date *</label>
                <input type="date" className={inputCls} value={qcEndDate} onChange={e => setQcEndDate(e.target.value)} /></div>
              <div><label className={labelCls}>QA Passed? *</label>
                <div className="flex gap-3">
                  <button onClick={() => setQaPassed(true)} className={`px-4 py-2 rounded-lg text-sm border ${qaPassed === true ? "bg-green-600 text-white border-green-600" : "border-gray-200"}`}>✅ Passed</button>
                  <button onClick={() => setQaPassed(false)} className={`px-4 py-2 rounded-lg text-sm border ${qaPassed === false ? "bg-red-600 text-white border-red-600" : "border-gray-200"}`}>❌ Failed</button>
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div><label className={labelCls}>Labels Passed *</label>
                  <input type="number" className={inputCls} value={labelsPassed} onChange={e => setLabelsPassed(e.target.value)} /></div>
                <div><label className={labelCls}>Labels Rejected *</label>
                  <input type="number" className={inputCls} value={labelsRejected} onChange={e => setLabelsRejected(e.target.value)} /></div>
              </div>
              {Number(labelsRejected) > 0 && (
                <div><label className={labelCls}>Rejection Reason</label>
                  <input type="text" className={inputCls} value={rejectionReason} onChange={e => setRejectionReason(e.target.value)} placeholder="e.g. Colour mismatch, print defect" /></div>
              )}
              <div className="flex items-center gap-2">
                <input type="checkbox" id="reprint" checked={reprintReq} onChange={e => setReprintReq(e.target.checked)} />
                <label htmlFor="reprint" className="text-sm text-gray-600">Re-print required for rejected labels</label>
              </div>
              <div><label className={labelCls}>Note</label>
                <input type="text" className={inputCls} value={note} onChange={e => setNote(e.target.value)} /></div>
            </>
          )}

          {/* Dispatched */}
          {next === "Dispatched" && (
            <>
              <div><label className={labelCls}>Dispatch Date *</label>
                <input type="date" className={inputCls} value={dispatchDate} onChange={e => setDispatchDate(e.target.value)} /></div>
              <div><label className={labelCls}>Courier Name *</label>
                <input type="text" className={inputCls} value={courierName} onChange={e => setCourierName(e.target.value)} placeholder="e.g. Blue Dart, DTDC" /></div>
              <div><label className={labelCls}>Tracking Number *</label>
                <input type="text" className={inputCls} value={trackingNo} onChange={e => setTrackingNo(e.target.value)} /></div>
              <div className="grid grid-cols-2 gap-3">
                <div><label className={labelCls}>No. of Boxes</label>
                  <input type="number" className={inputCls} value={boxCount} onChange={e => setBoxCount(e.target.value)} /></div>
                <div><label className={labelCls}>Weight (kg)</label>
                  <input type="number" className={inputCls} value={weightKg} onChange={e => setWeightKg(e.target.value)} /></div>
              </div>
              <div><label className={labelCls}>Note</label>
                <input type="text" className={inputCls} value={note} onChange={e => setNote(e.target.value)} /></div>
            </>
          )}

          {/* Closed */}
          {next === "Closed" && (
            <>
              <div className="bg-green-50 border border-green-200 rounded-xl p-4 text-sm text-green-800 space-y-1">
                <p>✅ QC Passed: {job.qc.labels_passed?.toLocaleString()} labels</p>
                <p>✅ Dispatched: {fmt(job.timeline.dispatch_date)} via {job.dispatch.courier_name}</p>
                <p>✅ Tracking: {job.dispatch.tracking_no}</p>
              </div>
              <div><label className={labelCls}>Invoice Number *</label>
                <input type="text" className={inputCls} value={invoiceNo} onChange={e => setInvoiceNo(e.target.value)} placeholder="e.g. INV-2026-0101" /></div>
              <div><label className={labelCls}>Payment Received Date *</label>
                <input type="date" className={inputCls} value={paymentDate} onChange={e => setPaymentDate(e.target.value)} /></div>
              <div><label className={labelCls}>Closing Note</label>
                <input type="text" className={inputCls} value={closingNote} onChange={e => setClosingNote(e.target.value)} /></div>
            </>
          )}

          {error && <p className="text-xs text-red-500 bg-red-50 px-3 py-2 rounded-lg">{error}</p>}
        </div>

        <div className="px-6 py-4 border-t border-gray-100 flex gap-3 justify-end">
          <button onClick={onClose} className="px-4 py-2 text-sm border border-gray-200 rounded-lg hover:bg-gray-50">Cancel</button>
          <button onClick={handleSave} disabled={saving}
            className="px-4 py-2 text-sm bg-[#d13e56] text-white rounded-lg hover:bg-[#b8354b] disabled:opacity-40">
            {saving ? "Saving…" : `Confirm → ${next}`}
          </button>
        </div>
      </div>
    </div>
  );
}
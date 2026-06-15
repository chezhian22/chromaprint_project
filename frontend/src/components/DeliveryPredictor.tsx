import { useState, useEffect, useRef } from "react";
import { api, PredictionResult } from "../api";

interface Props { planner: string; onJobCreated: () => void; }

interface ERPDashboard {
  new_pos: any[];
  incomplete_splits: any[];
}

function fmt(d: string) {
  if (!d) return "—";
  const [y, m, day] = d.split("-");
  return `${day}/${m}/${y}`;
}

const RISK_CLS: Record<string, string> = {
  "On Track":     "crb-ontrack",
  "Slight Delay": "crb-slight",
  "At Risk":      "crb-atrisk",
};

type Step = 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8;

export default function DeliveryPredictor({ planner, onJobCreated }: Props) {
  const [step,       setStep]       = useState<Step>(1);
  const [dashboard,  setDashboard]  = useState<ERPDashboard>({ new_pos: [], incomplete_splits: [] });
  const [search,     setSearch]     = useState("");
  const [showDropdown, setShowDropdown] = useState(false);
  const [selectedPO, setSelectedPO] = useState<any | null>(null);
  const [splitInfo,  setSplitInfo]  = useState<any>(null);
  const [result,     setResult]     = useState<PredictionResult | null>(null);
  const [createdId,  setCreatedId]  = useState("");
  const searchRef = useRef<HTMLDivElement>(null);

  const [orderDate,     setOrderDate]     = useState(new Date().toISOString().slice(0, 10));
  const [shiftHours,    setShiftHours]    = useState(8);
  const [excessPct,     setExcessPct]     = useState("5");
  const [preProdDays,   setPreProdDays]   = useState("2");
  const [postProdDays,  setPostProdDays]  = useState("2");
  const [machineId,     setMachineId]     = useState("");
  const [confirmedDate, setConfirmedDate] = useState("");
  const [confirmReason, setConfirmReason] = useState("");
  const [splitQty,      setSplitQty]      = useState("");
  const [isSplit,       setIsSplit]        = useState(false);
  const [loading,       setLoading]       = useState(false);
  const [error,         setError]         = useState("");

  useEffect(() => {
    fetch("http://localhost:8000/erp/orders/dashboard")
      .then(r => r.json())
      .then(setDashboard)
      .catch(console.error);
  }, []);

  useEffect(() => {
    function handleClick(e: MouseEvent) {
      if (searchRef.current && !searchRef.current.contains(e.target as Node)) {
        setShowDropdown(false);
      }
    }
    document.addEventListener("mousedown", handleClick);
    return () => document.removeEventListener("mousedown", handleClick);
  }, []);

  const searchLower = search.toLowerCase();
  const filteredNew = dashboard.new_pos.filter(p =>
    !search || p.po_no.toLowerCase().includes(searchLower) || p.customer.toLowerCase().includes(searchLower)
  );
  const filteredIncomplete = dashboard.incomplete_splits.filter(p =>
    !search || p.po_no.toLowerCase().includes(searchLower) || p.customer.toLowerCase().includes(searchLower)
  );
  const hasResults = filteredNew.length > 0 || filteredIncomplete.length > 0;

  function selectPO(po: any, fromSplit?: any) {
    setSelectedPO(po);
    setSearch(`${po.po_no} — ${po.customer}`);
    setShowDropdown(false);
    setSplitInfo(fromSplit || null);
    setSplitQty(fromSplit ? String(fromSplit.remaining_qty) : "");
    setIsSplit(!!fromSplit);
  }

  async function handleCalculate() {
    if (!selectedPO) return;
    setLoading(true); setError("");
    try {
      const effectiveQty = isSplit && splitQty ? Number(splitQty) : undefined;
      const res = await api.predict(planner, {
        po_no:          selectedPO.po_no,
        order_date:     orderDate,
        shift_hours:    shiftHours,
        excess_pct:     parseFloat(excessPct),
        pre_prod_days:  parseInt(preProdDays),
        post_prod_days: parseInt(postProdDays),
        machine_id:     machineId || undefined,
        split_qty:      effectiveQty,
      } as any);
      setResult(res);
      setConfirmedDate(res.selected_machine.predicted_date);
      setStep(3);
    } catch (e: any) { setError(e.message); }
    finally { setLoading(false); }
  }

  async function handleMachineChange(mid: string) {
    if (!selectedPO) return;
    setMachineId(mid); setLoading(true);
    try {
      const effectiveQty = isSplit && splitQty ? Number(splitQty) : undefined;
      const res = await api.predict(planner, {
        po_no: selectedPO.po_no, order_date: orderDate,
        shift_hours: shiftHours, excess_pct: parseFloat(excessPct),
        pre_prod_days: parseInt(preProdDays), post_prod_days: parseInt(postProdDays),
        machine_id: mid, split_qty: effectiveQty,
      } as any);
      setResult(res);
      setConfirmedDate(res.selected_machine.predicted_date);
    } catch (e: any) { setError(e.message); }
    finally { setLoading(false); }
  }

  async function handleConfirm() {
    if (!result || !confirmedDate || !confirmReason.trim()) {
      setError("Please enter a reason before confirming."); return;
    }
    setLoading(true); setError("");
    try {
      const res = await api.confirmPrediction(planner, result.prediction_id, confirmedDate, confirmReason);
      setCreatedId(res.job_card_id);
      setStep(8);
      onJobCreated();
      fetch("http://localhost:8000/erp/orders/dashboard")
        .then(r => r.json()).then(setDashboard).catch(console.error);
    } catch (e: any) { setError(e.message); }
    finally { setLoading(false); }
  }

  function reset() {
    setStep(1); setSelectedPO(null); setResult(null); setCreatedId("");
    setSearch(""); setMachineId(""); setConfirmedDate(""); setConfirmReason("");
    setError(""); setShiftHours(8); setExcessPct("5");
    setPreProdDays("2"); setPostProdDays("2");
    setSplitQty(""); setIsSplit(false); setSplitInfo(null);
    fetch("http://localhost:8000/erp/orders/dashboard")
      .then(r => r.json()).then(setDashboard).catch(console.error);
  }

  const si = (result as any)?.split_info;

  return (
    <div className="predictor">

      {/* Step indicator */}
      <div className="step-bar">
        {["PO Select","Inputs","Roll Calc","Machine","Timeline","Edit","Confirm","Done"].map((s, i) => (
          <div key={s} className="step-item">
            <div className={`step-circle${step > i + 1 ? " done" : step === i + 1 ? " active" : ""}`}>
              {step > i + 1 ? "✓" : i + 1}
            </div>
            <span className="step-label">{s}</span>
            {i < 7 && <div className="step-connector" />}
          </div>
        ))}
      </div>

      {error && <div className="alert-error">{error}</div>}

      {/* STEP 1 — PO Selection */}
      {step === 1 && (
        <div className="pred-card pred-card--brand">
          <h2 className="pred-card-title">Step 1 — Select PO from ERP</h2>
          <p className="pred-card-sub">Type PO number or customer name to search.</p>

          <div className="po-search-wrap" ref={searchRef}>
            <label className="form-label">Search PO Number or Customer</label>
            <input
              type="text"
              className="form-input"
              placeholder="e.g. PO-5001 or Reliance..."
              value={search}
              onChange={e => { setSearch(e.target.value); setShowDropdown(true); setSelectedPO(null); }}
              onFocus={() => setShowDropdown(true)}
            />

            {showDropdown && (search || true) && (
              <div className="po-dropdown">

                {filteredNew.length > 0 && (
                  <>
                    <div className="podo-section-head">
                      <p className="podo-section-head-text">
                        New POs — Not Yet Started ({filteredNew.length})
                      </p>
                    </div>
                    {filteredNew.map(po => (
                      <div key={po.po_no} onClick={() => selectPO(po)} className="podo-item">
                        <div className="podo-item-head">
                          <div className="podo-item-left">
                            <p className="podo-item-pono">{po.po_no}</p>
                            <p className="podo-item-customer">{po.customer} — {po.label_type}</p>
                          </div>
                          <div className="podo-item-right">
                            <p className="podo-item-qty-label">Order Qty</p>
                            <p className="podo-item-qty-val">{po.order_qty.toLocaleString()} pcs</p>
                          </div>
                        </div>
                      </div>
                    ))}
                  </>
                )}

                {filteredIncomplete.length > 0 && (
                  <>
                    <div className="podo-section-head podo-section-head--split">
                      <p className="podo-section-head-text">
                        ⚠️ Incomplete Splits — Remaining Qty Not Yet Planned ({filteredIncomplete.length})
                      </p>
                    </div>
                    {filteredIncomplete.map(po => (
                      <div key={po.po_no} onClick={() => selectPO(po, po)} className="podo-item podo-item--split">
                        <div className="podo-item-head">
                          <div className="podo-item-left">
                            <p className="podo-item-pono">{po.po_no}</p>
                            <p className="podo-item-customer">{po.customer} — {po.label_type}</p>
                          </div>
                          <div className="podo-item-right">
                            <p className="podo-item-qty-label">Total Order</p>
                            <p className="podo-item-qty-val">{po.order_qty.toLocaleString()} pcs</p>
                          </div>
                        </div>
                        <div className="podo-splits">
                          {po.splits.map((s: any) => (
                            <div key={s.job_id} className="podo-split-row">
                              <span className="podo-split-done">✅ {s.job_id}</span>
                              <span className="podo-split-qty">{s.order_qty.toLocaleString()} pcs</span>
                              <span className="podo-split-status">{s.status}</span>
                            </div>
                          ))}
                          <div className="podo-split-remaining">
                            <span className="podo-split-remaining-label">⚠️ Not created yet</span>
                            <span className="podo-split-remaining-qty">{po.remaining_qty.toLocaleString()} pcs remaining</span>
                          </div>
                        </div>
                      </div>
                    ))}
                  </>
                )}

                {!hasResults && search && (
                  <div className="podo-empty">No POs found for "{search}"</div>
                )}
                {!hasResults && !search && (
                  <div className="podo-empty">No pending POs available.</div>
                )}
              </div>
            )}
          </div>

          {selectedPO && (
            <>
              <div className="po-detail-grid">
                {([
                  ["Customer",         selectedPO.customer],
                  ["Label Type",       selectedPO.label_type],
                  ["Total Order Qty",  `${selectedPO.order_qty.toLocaleString()} pcs`],
                  ["Labels per Metre", `${selectedPO.labels_per_metre}`],
                  ["Colours",          `${selectedPO.colours_required}`],
                ] as [string, string][]).map(([k, v]) => (
                  <div key={k} className="po-detail-item">
                    <p className="po-detail-label">{k}</p>
                    <p className="po-detail-val">{v}</p>
                  </div>
                ))}
              </div>

              {splitInfo ? (
                <div className="split-info-panel--incomplete">
                  <p className="split-panel-title">⚠️ Incomplete Split — Create Remaining Job Card</p>
                  <div className="split-stats">
                    <div>
                      <p className="split-stat-label">Total Order</p>
                      <p className="split-stat-val ssv-default">{splitInfo.order_qty.toLocaleString()}</p>
                    </div>
                    <div>
                      <p className="split-stat-label">Already Planned</p>
                      <p className="split-stat-val ssv-brand">{splitInfo.planned_qty.toLocaleString()}</p>
                    </div>
                    <div>
                      <p className="split-stat-label">Remaining</p>
                      <p className="split-stat-val ssv-amber">{splitInfo.remaining_qty.toLocaleString()}</p>
                    </div>
                  </div>
                  <div>
                    <label className="form-label">Qty for this Job Card (pcs)</label>
                    <input type="text" className="form-input input-no-spin"
                      value={splitQty}
                      onChange={e => setSplitQty(e.target.value)} />
                  </div>
                </div>
              ) : (
                <div style={{ marginBottom: "1rem" }}>
                  <div className="split-toggle-row">
                    <input type="checkbox" id="split-toggle" checked={isSplit}
                      onChange={e => { setIsSplit(e.target.checked); if (!e.target.checked) setSplitQty(""); }} />
                    <label htmlFor="split-toggle" className="split-toggle-label">
                      Split this order — create job card for partial quantity
                    </label>
                  </div>
                  {isSplit && (
                    <div className="split-qty-panel">
                      <label className="form-label">Quantity for this Job Card (pcs) <span className="req">*</span></label>
                      <input type="text" className="form-input input-no-spin"
                        placeholder={`Max: ${selectedPO.order_qty.toLocaleString()}`}
                        value={splitQty}
                        onChange={e => setSplitQty(e.target.value)} />
                      {splitQty && Number(splitQty) > 0 && (
                        <div className="split-stats" style={{ marginTop: "0.75rem" }}>
                          <div>
                            <p className="split-stat-label">This Split</p>
                            <p className="split-stat-val ssv-amber">{Number(splitQty).toLocaleString()} pcs</p>
                          </div>
                          <div>
                            <p className="split-stat-label">Total Order</p>
                            <p className="split-stat-val ssv-default">{selectedPO.order_qty.toLocaleString()} pcs</p>
                          </div>
                          <div>
                            <p className="split-stat-label">Remaining After</p>
                            <p className="split-stat-val ssv-green">{Math.max(0, selectedPO.order_qty - Number(splitQty)).toLocaleString()} pcs</p>
                          </div>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              )}
            </>
          )}

          <button onClick={() => setStep(2)}
            disabled={!selectedPO || (isSplit && !splitQty) || (!!splitInfo && !splitQty)}
            className="btn-primary">
            Next — Enter Planner Inputs →
          </button>
        </div>
      )}

      {/* STEP 2 — Planner Inputs */}
      {step === 2 && (
        <div className="pred-card">
          <h2 className="pred-card-title">Step 2 — Planner Inputs</h2>
          {(isSplit || splitInfo) && (
            <div className="split-banner">
              Split job card — Qty: <strong>{Number(splitQty).toLocaleString()} pcs</strong> of {selectedPO?.order_qty.toLocaleString()} total
            </div>
          )}
          <div className="form-grid-2" style={{ marginBottom: "1.25rem" }}>
            <div className="form-field">
              <label className="form-label">Order Date</label>
              <input type="date" className="form-input" value={orderDate} onChange={e => setOrderDate(e.target.value)} />
            </div>
            <div className="form-field">
              <label className="form-label">Shift Hours</label>
              <select className="form-input" value={shiftHours} onChange={e => setShiftHours(Number(e.target.value))}>
                <option value={8}>8 hrs — Standard</option>
                <option value={9}>9 hrs — 1hr OT</option>
                <option value={10}>10 hrs — 2hr OT</option>
              </select>
            </div>
            <div className="form-field">
              <label className="form-label">Excess % (e.g. 2.5, 7.5)</label>
              <input type="text" className="form-input input-no-spin"
                placeholder="e.g. 5 or 2.5" value={excessPct} onChange={e => setExcessPct(e.target.value)} />
            </div>
            <div className="form-field">
              <label className="form-label">Pre-Production Days</label>
              <input type="text" className="form-input input-no-spin"
                value={preProdDays} onChange={e => setPreProdDays(e.target.value)} />
            </div>
            <div className="form-field">
              <label className="form-label">Post-Production Days</label>
              <input type="text" className="form-input input-no-spin"
                value={postProdDays} onChange={e => setPostProdDays(e.target.value)} />
            </div>
          </div>
          <div className="pred-footer">
            <button onClick={() => setStep(1)} className="btn-secondary">← Back</button>
            <button onClick={handleCalculate} disabled={loading} className="btn-primary-flex">
              {loading ? "Calculating…" : "Calculate Delivery Date →"}
            </button>
          </div>
        </div>
      )}

      {/* STEP 3 — Roll Calculation */}
      {step === 3 && result && (
        <div className="pred-card">
          <h2 className="pred-card-title">Step 3 — Roll Calculation</h2>
          {si?.is_split && (
            <div className="split-mini-panel">
              <div>
                <p className="split-stat-label">Total Order</p>
                <p className="split-stat-val ssv-default">{si.total_order_qty.toLocaleString()}</p>
              </div>
              <div>
                <p className="split-stat-label">This Split (Part {si.split_part})</p>
                <p className="split-stat-val ssv-amber">{si.effective_qty.toLocaleString()}</p>
              </div>
              <div>
                <p className="split-stat-label">Remaining After</p>
                <p className="split-stat-val ssv-green">{Math.max(0, si.remaining_after).toLocaleString()}</p>
              </div>
            </div>
          )}
          <div className="roll-calc-grid">
            {([
              ["Order Qty (this split)", `${result.roll_calculation.pieces_delivered - result.roll_calculation.extra_pieces} pcs`],
              ["Labels per Metre",       `${result.erp.labels_per_metre}`],
              ["Metres Needed",          `${result.roll_calculation.metres_needed.toFixed(2)} m`],
              [`Excess (${result.roll_calculation.excess_pct}%)`, `+ ${(result.roll_calculation.metres_to_produce - result.roll_calculation.metres_needed).toFixed(2)} m`],
              ["Total to Produce",       `${result.roll_calculation.metres_to_produce.toFixed(2)} m`],
              ["Shift Hours",            `${result.shift.shift_hours} hrs`],
              ["Daily Output",           `${result.shift.daily_output.toFixed(0)} m/day`],
              ["Production Days",        `${result.selected_machine.production_days} day(s)`],
              ["Pieces Delivered",       `${result.roll_calculation.pieces_delivered.toLocaleString()} pcs`],
              ["Extra Pieces",           `${result.roll_calculation.extra_pieces.toLocaleString()} pcs`],
            ] as [string, string][]).map(([k, v]) => (
              <div key={k} className="roll-calc-item">
                <p className="roll-calc-label">{k}</p>
                <p className="roll-calc-val">{v}</p>
              </div>
            ))}
          </div>
          <div className="pred-footer">
            <button onClick={() => setStep(2)} className="btn-secondary">← Back</button>
            <button onClick={() => setStep(4)} className="btn-primary-flex">Next — Machine →</button>
          </div>
        </div>
      )}

      {/* STEP 4 — Machine */}
      {step === 4 && result && (
        <div className="pred-card">
          <h2 className="pred-card-title">Step 4 — Machine Recommendation</h2>
          <div className="machine-list">
            {result.machine_options.map((m, idx) => (
              <div key={m.machine_id} onClick={() => handleMachineChange(m.machine_id)}
                className={`machine-option${result.selected_machine.machine_id === m.machine_id ? " selected" : ""}`}>
                <div className="machine-option-head">
                  <div className="machine-option-left">
                    <div className="machine-name-row">
                      <p className="machine-name-text">{m.machine_name}</p>
                      <span className={`machine-badge ${idx === 0 ? "machine-badge--best" : "machine-badge--alt"}`}>
                        {idx === 0 ? "Best Fit" : "Alternate"}
                      </span>
                    </div>
                    <p className="machine-meta">Free: {fmt(m.machine_free_from)} · {m.production_days} day(s) · {m.daily_output.toFixed(0)} m/day</p>
                  </div>
                  <div className="machine-pred-block">
                    <p className="machine-pred-label">Predicted</p>
                    <p className="machine-pred-val">{fmt(m.predicted_date)}</p>
                  </div>
                </div>
              </div>
            ))}
          </div>
          {loading && <p className="machine-recalc animate-pulse">Recalculating…</p>}
          <div className="pred-footer">
            <button onClick={() => setStep(3)} className="btn-secondary">← Back</button>
            <button onClick={() => setStep(5)} className="btn-primary-flex">Next — Timeline →</button>
          </div>
        </div>
      )}

      {/* STEP 5 — Timeline */}
      {step === 5 && result && (
        <div className="pred-card">
          <h2 className="pred-card-title">Step 5 — Delivery Timeline</h2>
          <div className="tl-steps">
            {([
              { label: "Order Received",                                     date: result.timeline.order_date,     note: "",                                             highlight: false },
              {  label: `Pre-Production (${result.timeline.pre_prod_days}d)`, date: result.timeline.pre_prod_end,   note: "Machine prep, material readiness",             highlight: false },
              { label: `Production (${result.timeline.production_days}d)`,   date: result.timeline.production_end, note: `${result.shift.shift_hours}hr · ${result.shift.daily_output.toFixed(0)}m/day`, highlight: false },
              { label: `Post Buffer (${result.timeline.post_prod_days}d)`,   date: result.timeline.predicted_date, note: "QA, cutting, packing, dispatch",               highlight: false },
              { label: "Predicted Delivery",                                 date: result.timeline.predicted_date, note: "Sundays auto-excluded",                        highlight: true  },
            ] as any[]).map((item, idx) => (
              <div key={idx} className="tl-step">
                <div className="tl-icon-col">
                  <div className={`tl-icon${item.highlight ? " highlight" : ""}`}>{item.icon}</div>
                  {idx < 4 && <div className="tl-connector" />}
                </div>
                <div className={`tl-content${item.highlight ? " highlight" : ""}`}>
                  <div className="tl-row">
                    <p className={`tl-label${item.highlight ? " highlight" : ""}`}>{item.label}</p>
                    <p className={`tl-date${item.highlight ? " highlight" : ""}`}>{fmt(item.date)}</p>
                  </div>
                  {item.note && <p className="tl-note">{item.note}</p>}
                </div>
              </div>
            ))}
          </div>
          <div className="pred-footer">
            <button onClick={() => setStep(4)} className="btn-secondary">← Back</button>
            <button onClick={() => setStep(6)} className="btn-primary-flex">Next — Edit →</button>
          </div>
        </div>
      )}

      {/* STEP 6 — Edit */}
      {step === 6 && result && (
        <div className="pred-card">
          <h2 className="pred-card-title">Step 6 — Edit Before Confirming</h2>
          <p className="pred-card-sub">System predicted: <strong>{fmt(result.timeline.predicted_date)}</strong></p>
          <div style={{ marginBottom: "1rem" }}>
            <label className="form-label">Confirm Delivery Date (editable)</label>
            <input type="date" className="form-input" value={confirmedDate} onChange={e => setConfirmedDate(e.target.value)} />
            {confirmedDate && confirmedDate !== result.timeline.predicted_date && (() => {
              const diff = Math.round((new Date(confirmedDate).getTime() - new Date(result.timeline.predicted_date).getTime()) / 86400000);
              return (
                <div className={`pred-diff-banner ${diff > 0 ? "pred-diff--late" : "pred-diff--early"}`}>
                  {diff > 0 ? `+${diff}d later than predicted` : `${Math.abs(diff)}d earlier than predicted`}
                </div>
              );
            })()}
          </div>
          <div className="pred-footer">
            <button onClick={() => setStep(5)} className="btn-secondary">← Back</button>
            <button onClick={() => setStep(7)} className="btn-primary-flex">Next — Confirm →</button>
          </div>
        </div>
      )}

      {/* STEP 7 — Confirm */}
      {step === 7 && result && (
        <div className="pred-card">
          <h2 className="pred-card-title">Step 7 — Review & Confirm</h2>
          {si?.is_split && (
            <div className="split-info-panel--incomplete">
              <p className="split-panel-title">Split Job Card — Part {si.split_part}</p>
              <div className="split-stats">
                <div>
                  <p className="split-stat-label">Total Order</p>
                  <p className="split-stat-val ssv-default">{si.total_order_qty.toLocaleString()}</p>
                </div>
                <div>
                  <p className="split-stat-label">This Split</p>
                  <p className="split-stat-val ssv-amber">{si.effective_qty.toLocaleString()}</p>
                </div>
                <div>
                  <p className="split-stat-label">Remaining After</p>
                  <p className="split-stat-val ssv-green">{Math.max(0, si.remaining_after).toLocaleString()}</p>
                </div>
              </div>
            </div>
          )}
          <div className="confirm-grid">
            {([
              ["Customer",          result.erp.customer],
              ["PO No",             result.erp.po_no],
              ["Machine",           result.selected_machine.machine_name],
              ["Shift Hours",       `${result.shift.shift_hours} hrs`],
              ["Metres to Produce", `${result.roll_calculation.metres_to_produce.toFixed(2)} m`],
              ["Pieces Delivered",  `${result.roll_calculation.pieces_delivered.toLocaleString()} pcs`],
              ["System Predicted",  fmt(result.timeline.predicted_date)],
              ["Planner Confirmed", fmt(confirmedDate)],
            ] as [string, string][]).map(([k, v]) => (
              <div key={k} className="confirm-item">
                <p className="confirm-key">{k}</p>
                <p className="confirm-val">{v}</p>
              </div>
            ))}
          </div>

          {result.cascade_preview.length > 0 ? (
            <div className="cascade-section">
              <p className="cascade-title">⚠️ Cascade — {result.cascade_preview.length} job(s) affected</p>
              <div className="cascade-wrap">
                <table className="cascade-table">
                  <thead className="cascade-thead">
                    <tr>{["Job","Customer","Old","New","Impact","Risk"].map(h => <th key={h} className="cascade-th">{h}</th>)}</tr>
                  </thead>
                  <tbody>
                    {result.cascade_preview.map((c, i) => (
                      <tr key={i} className="cascade-tr">
                        <td className="cascade-td cascade-td--job">{c.job_id}</td>
                        <td className="cascade-td cascade-td--cust">{c.customer}</td>
                        <td className="cascade-td cascade-td--old">{fmt(c.old_delivery)}</td>
                        <td className="cascade-td cascade-td--new">{fmt(c.new_delivery)}</td>
                        <td className="cascade-td cascade-td--push">+{c.days_pushed}d</td>
                        <td className="cascade-td">
                          <span className={`cascade-risk-badge ${RISK_CLS[c.risk] ?? "crb-default"}`}>{c.risk}</span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          ) : (
            <div className="no-cascade-banner">✅ No cascade impact.</div>
          )}

          <div style={{ marginBottom: "1rem" }}>
            <label className="form-label">Confirmation Reason <span className="req">*</span></label>
            <input type="text" placeholder="e.g. Normal order — confirmed as predicted"
              className="form-input" value={confirmReason} onChange={e => setConfirmReason(e.target.value)} />
          </div>
          <div className="pred-footer">
            <button onClick={() => setStep(6)} className="btn-secondary">← Back</button>
            <button onClick={handleConfirm} disabled={loading || !confirmReason.trim()} className="btn-confirm">
              {loading ? "Creating…" : "✅ Confirm & Create Job Card"}
            </button>
          </div>
        </div>
      )}

      {/* STEP 8 — Success */}
      {step === 8 && (
        <div className="success-card">
          <div className="success-emoji">🎉</div>
          <h2 className="success-title">Job Card Created!</h2>
          <p className="success-jobid">{createdId}</p>
          <p className="success-msg">Job card added to tracker. All cascade impacts applied.</p>
          <button onClick={reset} className="btn-primary" style={{ width: "auto", padding: "0.625rem 2rem" }}>
            Create Another
          </button>
        </div>
      )}
    </div>
  );
}

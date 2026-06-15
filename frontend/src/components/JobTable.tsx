import { Job } from "../api";
import { StatusBadge, RiskBadge, fmt } from "./StatusBadge";

interface Props {
  jobs: Job[];
  onViewClick: (job: Job) => void;
  onEditClick?: (job: Job) => void;
}

function safe(v: number | null | undefined) { return v ?? 0; }

export default function JobTable({ jobs, onViewClick, onEditClick }: Props) {
  return (
    <div className="table-container">
      <div className="table-scroll">
        <table className="job-table" style={{ minWidth: 900 }}>
          <thead>
            <tr className="job-th-head-row">
              {["Job Card","PO No","Customer","Machine","Order Qty","Excess %","Total Qty","Metres"].map(h => (
                <th key={h} className="job-th">{h}</th>
              ))}
              <th className="job-th-stack">
                Order Date<br />
                <span className="job-th-sub">& Prod Start</span>
              </th>
              <th className="job-th-stack">
                Sys Predicted<br />
                <span className="job-th-sub">& Confirmed</span>
              </th>
              {["Status","Risk","Actions"].map(h => (
                <th key={h} className="job-th">{h}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {jobs.map((j, idx) => (
              <tr key={j.id} className={`job-row ${idx % 2 === 0 ? "odd" : "even"}`}>
                <td className="job-td td-id">{j.id}</td>
                <td className="job-td td-po">{j.po_no}</td>
                <td className="job-td td-customer" title={j.customer}>{j.customer}</td>
                <td className="job-td td-machine">{j.machine_name}</td>
                <td className="job-td td-right">{safe(j.order_qty).toLocaleString()}</td>
                <td className="job-td td-center">{safe(j.excess_pct)}%</td>
                <td className="job-td td-right">{safe(j.total_qty).toLocaleString()}</td>
                <td className="job-td td-right">{safe(j.metres_to_produce).toFixed(0)}m</td>
                <td className="job-td">
                  <div className="td-date-primary">{fmt(j.timeline?.order_date)}</div>
                  <div className="td-date-secondary">{fmt(j.timeline?.production_start)}</div>
                </td>
                <td className="job-td">
                  <div className="td-date-primary">{fmt(j.timeline?.predicted_date)}</div>
                  <div className="td-confirmed">{fmt(j.timeline?.confirmed_date)}</div>
                </td>
                <td className="job-td"><StatusBadge label={j.status} /></td>
                <td className="job-td"><RiskBadge label={j.risk} /></td>
                <td className="job-td table-actions">
                  <div className="tbl-actions-row">
                    <button onClick={() => onViewClick(j)} className="tbl-view-btn">View</button>
                    {onEditClick && (
                      <button onClick={() => onEditClick(j)} className="tbl-edit-btn">Edit</button>
                    )}
                  </div>
                </td>
              </tr>
            ))}
            {jobs.length === 0 && (
              <tr><td colSpan={13} className="table-empty">No job cards found.</td></tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}

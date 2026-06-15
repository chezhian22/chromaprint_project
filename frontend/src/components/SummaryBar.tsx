import { JobSummary } from "../api";
import { STATUS_CLS } from "./StatusBadge";

interface Props { summary: JobSummary; activeFilter: string; onFilter: (s: string) => void; }

const STATUSES = [
  "In Queue", "Production In Progress", "Production Hold",
  "Production Completed", "QC In Progress", "QC Completed",
  "Dispatched", "Closed"
];

export default function SummaryBar({ summary, activeFilter, onFilter }: Props) {
  return (
    <div className="summarybar">
      <div className="summarybar-metrics">
        {[
          { label: "Total Active", val: summary["Total"] - summary["Closed"], cls: "smv-default" },
          { label: "In Production", val: summary["Production In Progress"], cls: "smv-brand" },
          { label: "QC / Dispatch", val: (summary["QC In Progress"] || 0) + (summary["QC Completed"] || 0) + (summary["Dispatched"] || 0), cls: "smv-brand" },
          { label: "Closed", val: summary["Closed"], cls: "smv-gray" },
        ].map(m => (
          <div key={m.label} className="summarybar-metric">
            <p className="summarybar-label">{m.label}</p>
            <p className={`summarybar-value ${m.cls}`}>{m.val}</p>
          </div>
        ))}
      </div>
      <div className="summarybar-filters">
        <button onClick={() => onFilter("")}
          className={`filter-pill${activeFilter === "" ? " active" : ""}`}>
          All Active
        </button>
        {STATUSES.map(s => (
          <button key={s} onClick={() => onFilter(s === activeFilter ? "" : s)}
            className={`filter-pill${activeFilter === s ? " active" : ""}`}>
            {s} ({(summary as any)[s] ?? 0})
          </button>
        ))}
        <button onClick={() => onFilter("__closed__")}
          className={`filter-pill-sm${activeFilter === "__closed__" ? " active" : ""}`}>
          Show Closed ({summary["Closed"]})
        </button>
      </div>
    </div>
  );
}

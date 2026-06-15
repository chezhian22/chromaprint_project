import { useState, useEffect } from "react";

type Period = "today" | "week" | "month" | "year";

interface Props {
  title: string;
  fetchFn: (period: Period) => Promise<any>;
  columns: { key: string; label: string; format?: (v: any) => string }[];
  summaryKeys?: { key: string; label: string; format?: (v: any) => string }[];
  colorKey?: string;
}

export function fmt(d: string | null | undefined): string {
  if (!d) return "—";
  const [y, m, day] = (d || "").split("-");
  return y && m && day ? `${day}/${m}/${y}` : d;
}

const PERIOD_LABELS: Record<Period, string> = {
  today: "Today", week: "This Week", month: "This Month", year: "This Year"
};

export default function ActivityTable({ title, fetchFn, columns, summaryKeys, colorKey }: Props) {
  const [period,  setPeriod]  = useState<Period>("today");
  const [data,    setData]    = useState<any>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    setLoading(true);
    fetchFn(period)
      .then(setData)
      .catch(console.error)
      .finally(() => setLoading(false));
  }, [period]);

  const colCount = Math.min(summaryKeys?.length ?? 0, 6);
  const colCls = colCount <= 2 ? "cols-2" : colCount === 3 ? "cols-3" : colCount <= 4 ? "cols-4" : "cols-6";

  return (
    <div className="activity">
      <div className="activity-head">
        <div className="activity-head-left">
          <p className="activity-title">{title}</p>
          {data?.summary && (
            <p className="activity-daterange">
              {data.from_date !== data.to_date
                ? `${fmt(data.from_date)} — ${fmt(data.to_date)}`
                : fmt(data.from_date)}
            </p>
          )}
        </div>
        <div className="period-btns">
          {(Object.keys(PERIOD_LABELS) as Period[]).map(p => (
            <button key={p} onClick={() => setPeriod(p)}
              className={`period-btn${period === p ? " active" : ""}`}>
              {PERIOD_LABELS[p]}
            </button>
          ))}
        </div>
      </div>

      {data?.summary && summaryKeys && (
        <div className={`activity-summary ${colCls}`}>
          {summaryKeys.map(s => (
            <div key={s.key} className="summary-card">
              <p className="summary-card-label">{s.label}</p>
              <p className="summary-card-value">
                {s.format ? s.format(data.summary[s.key]) : (data.summary[s.key] ?? "—")}
              </p>
            </div>
          ))}
        </div>
      )}

      {loading ? (
        <p className="activity-loading animate-pulse">Loading...</p>
      ) : !data?.rows?.length ? (
        <div className="activity-empty">
          <p className="activity-empty-text">No records for this period.</p>
        </div>
      ) : (
        <div className="activity-table-wrap">
          <div className="activity-table-scroll">
            <table className="activity-table">
              <thead className="activity-thead">
                <tr>
                  {columns.map(c => (
                    <th key={c.key} className="activity-th">{c.label}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {data.rows.map((row: any, idx: number) => (
                  <tr key={idx} className={`activity-row ${idx % 2 === 0 ? "odd" : "even"}`}>
                    {columns.map(c => {
                      const val = row[c.key];
                      const display = c.format ? c.format(val) : (val ?? "—");
                      let colorCls = "";
                      if (c.key === colorKey && typeof val === "number") {
                        colorCls = val >= 90 ? "cell-green" : val >= 70 ? "cell-amber" : "cell-red";
                      }
                      return (
                        <td key={c.key} className={`activity-td ${colorCls}`}>{display}</td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}

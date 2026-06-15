import { useState } from "react";
import { GanttJob } from "../api";

// Dynamic color values kept here for computed inline styles
const C = {
  bdrS:   "#b0b7c3",
  t2:     "#374151",
  amber:  "#d97706",
  amberD: "rgba(217,119,6,0.08)",
};

type JobStatus     = "In Progress" | "Queued" | "Completed" | "On Hold";
type MachineStatus = "Running"     | "Idle"   | "On Hold";

const STATUS_COLOR: Record<JobStatus, string> = {
  "In Progress": "#22c55e",
  "Queued":      "#6b7280",
  "Completed":   "#7c3aed",
  "On Hold":     "#ef4444",
};

const STATUS_CFG: Record<MachineStatus, { color: string }> = {
  "Running": { color: "#22c55e" },
  "Idle":    { color: "#6b7280" },
  "On Hold": { color: "#ef4444" },
};

function mapStatus(apiStatus: string): JobStatus {
  switch (apiStatus) {
    case "Production In Progress":
    case "QC In Progress":
      return "In Progress";
    case "Production Completed":
    case "QC Completed":
    case "Dispatched":
    case "Closed":
      return "Completed";
    case "Production Hold":
      return "On Hold";
    default:
      return "Queued";
  }
}

// ── Time window: yesterday → +7 days ──────────────────────────────────────────
const tod = new Date(); tod.setHours(0, 0, 0, 0);
const WIN_START  = new Date(tod); WIN_START.setDate(tod.getDate() - 1);
const WIN_END_EX = new Date(tod); WIN_END_EX.setDate(tod.getDate() + 8);
const TOTAL_MS   = WIN_END_EX.getTime() - WIN_START.getTime();
const N_DAYS     = 9; // WIN_START + 8 more days

const leftPct  = (d: Date) => Math.max(0, Math.min(100, (d.getTime() - WIN_START.getTime()) / TOTAL_MS * 100));
const widthPct = (s: Date, e: Date) => Math.max(0.5, Math.min(100 - leftPct(s), (e.getTime() - s.getTime()) / TOTAL_MS * 100));

const DAY_COLS = ([-1, 0, 1, 2, 3, 4, 5, 6, 7] as const).map(offset => {
  const d = new Date(tod); d.setDate(tod.getDate() + offset);
  const label = offset === -1 ? "Yesterday"
    : offset === 0 ? "Today"
    : offset === 1 ? "Tomorrow"
    : d.toLocaleDateString("en-GB", { weekday: "short", day: "2-digit", month: "short" });
  return { date: d, label, isToday: offset === 0, leftPct: leftPct(d) };
});

const HOUR_TICKS: { pct: number; label: string }[] = [];
for (let i = 0; i < N_DAYS; i++) {
  for (const h of [6, 12, 18]) {
    const d = new Date(WIN_START); d.setDate(d.getDate() + i); d.setHours(h, 0, 0, 0);
    if (d >= WIN_START && d < WIN_END_EX)
      HOUR_TICKS.push({ pct: leftPct(d), label: `${String(h).padStart(2, "0")}:00` });
  }
}

function fmtFull(d: Date) {
  return d.toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" });
}

interface TipState {
  x: number; barTop: number; barBottom: number;
  job: GanttJob; status: JobStatus;
  start: Date; complete: Date; delivery: Date;
}

interface Props { jobs: GanttJob[] }

export default function GanttChart({ jobs }: Props) {
  const [tooltip, setTooltip] = useState<TipState | null>(null);

  const windowJobs = jobs.filter(j => new Date(j.start_date) < WIN_END_EX && new Date(j.end_date) > WIN_START);
  const machines   = Array.from(new Set(windowJobs.map(j => j.machine_name))).sort();

  function getMachineStatus(m: string): MachineStatus {
    const mj = windowJobs.filter(j => j.machine_name === m);
    if (mj.some(j => mapStatus(j.status) === "In Progress")) return "Running";
    if (mj.some(j => mapStatus(j.status) === "On Hold"))     return "On Hold";
    return "Idle";
  }

  const running    = machines.filter(m => getMachineStatus(m) === "Running").length;
  const inProgress = windowJobs.filter(j => mapStatus(j.status) === "In Progress").length;

  function showTip(e: React.MouseEvent, job: GanttJob) {
    const rect = (e.currentTarget as HTMLElement).getBoundingClientRect();
    setTooltip({
      x: e.clientX, barTop: rect.top, barBottom: rect.bottom,
      job, status: mapStatus(job.status),
      start:    new Date(job.start_date),
      complete: new Date(job.end_date),
      delivery: new Date(job.confirmed_date),
    });
  }

  const rangeLabel = `${DAY_COLS[0].date.toLocaleDateString("en-GB", { day: "2-digit", month: "short" })} – ${DAY_COLS[DAY_COLS.length - 1].date.toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" })}`;

  return (
    <div className="mg-wrap">
      <div className="mg-hdr">
        <div>
          <h2 className="mg-title">Machine Schedule — Gantt View</h2>
          <p className="mg-sub">
            {rangeLabel} &nbsp;·&nbsp; {running}/{machines.length} machines running &nbsp;·&nbsp;
            {inProgress} jobs in progress &nbsp;·&nbsp; {windowJobs.length} total
          </p>
        </div>
      </div>

      <div className="mg-card">
        <div className="mg-scroll">
          <div className="mg-inner">

            {/* Axis header */}
            <div className="mg-axis-row">
              <div className="mg-axis-label" />
              <div className="mg-axis-days">
                <div className="mg-axis-day-row">
                  {DAY_COLS.map((day, i) => (
                    <div
                      key={i}
                      className="mg-day-cell"
                      style={{
                        borderRight:  i < 2 ? `1px solid ${C.bdrS}` : "none",
                        background:   day.isToday ? C.amberD : "transparent",
                      }}
                    >
                      <span className={day.isToday ? "mg-day-label mg-day-label--today" : "mg-day-label"}>
                        {day.label}{day.isToday ? " · Today" : ""}
                      </span>
                    </div>
                  ))}
                </div>
                <div className="mg-axis-ticks-row">
                  {HOUR_TICKS.map(tick => (
                    <div key={tick.pct} className="mg-hour-tick" style={{ left: `${tick.pct}%` }}>
                      <span>{tick.label}</span>
                    </div>
                  ))}
                </div>
              </div>
            </div>

            {/* Machine rows */}
            {machines.map((machine, mi) => {
              const mJobs = windowJobs.filter(j => j.machine_name === machine);
              const st    = getMachineStatus(machine);
              const cfg   = STATUS_CFG[st];
              return (
                <div key={machine} className={`mg-machine-row${mi % 2 === 1 ? " mg-machine-row--alt" : ""}`}>
                  <div className="mg-machine-label">
                    <span
                      className="mg-machine-dot"
                      style={{ background: cfg.color, boxShadow: st === "Running" ? `0 0 5px ${cfg.color}` : "none" }}
                    />
                    <div>
                      <div className="mg-machine-name">{machine}</div>
                      <div className="mg-machine-status" style={{ color: cfg.color }}>{st}</div>
                    </div>
                  </div>

                  <div className="mg-track">
                    {/* Day background tints */}
                    {DAY_COLS.map((day, i) => (
                      <div
                        key={i}
                        className="mg-day-band"
                        style={{
                          left:       `${day.leftPct}%`,
                          width:      `${100 / DAY_COLS.length}%`,
                          background: day.isToday ? C.amberD : i % 2 === 1 ? "rgba(0,0,0,0.018)" : "transparent",
                        }}
                      />
                    ))}
                    {/* Day dividers */}
                    {DAY_COLS.map((_, d) => (
                      <div key={d} className="mg-day-divider" style={{ left: `${(d / DAY_COLS.length) * 100}%` }} />
                    ))}
                    {/* Hour tick lines */}
                    {HOUR_TICKS.map(tick => (
                      <div key={tick.pct} className="mg-hour-line" style={{ left: `${tick.pct}%` }} />
                    ))}

                    {/* Job bars */}
                    {mJobs.map(job => {
                      const start    = new Date(job.start_date);
                      const complete = new Date(job.end_date);
                      const delivery = new Date(job.confirmed_date);
                      const lp  = leftPct(start);
                      const wp  = widthPct(start, complete);
                      const col = STATUS_COLOR[mapStatus(job.status)];
                      const spanMs   = complete.getTime() - start.getTime();
                      const delivPct = spanMs > 0 ? (delivery.getTime() - start.getTime()) / spanMs * 100 : 50;
                      const showDiamond = delivery >= WIN_START && delivery < WIN_END_EX;
                      return (
                        <div
                          key={job.id}
                          className="mg-job-bar"
                          style={{
                            left:        `${lp}%`,
                            width:       `${wp}%`,
                            background:  col + "22",
                            border:      `1px solid ${col}55`,
                            borderLeft:  `3px solid ${col}`,
                          }}
                          onMouseEnter={e => showTip(e, job)}
                          onMouseLeave={() => setTooltip(null)}
                        >
                          <span className="mg-job-id" style={{ color: col }}>{job.id}</span>
                          <span className="mg-job-customer">{job.customer}</span>
                          {showDiamond && (
                            <div
                              className="mg-job-diamond"
                              style={{ left: `calc(${Math.max(2, Math.min(90, delivPct))}% - 5px)`, background: C.amber }}
                            />
                          )}
                        </div>
                      );
                    })}

                    {mJobs.length === 0 && <div className="mg-no-jobs">No jobs scheduled</div>}
                  </div>
                </div>
              );
            })}

            {machines.length === 0 && (
              <div className="mg-empty">No jobs active in the yesterday – tomorrow window.</div>
            )}
          </div>
        </div>

        {/* Legend */}
        <div className="mg-legend">
          {(["In Progress", "Queued", "Completed", "On Hold"] as JobStatus[]).map(st => (
            <div key={st} className="mg-legend-item">
              <div
                className="mg-legend-swatch"
                style={{ background: STATUS_COLOR[st] + "33", border: `1px solid ${STATUS_COLOR[st]}` }}
              />
              <span className="mg-legend-text">{st}</span>
            </div>
          ))}
          <div className="mg-legend-item">
            <div className="mg-legend-diamond" style={{ background: C.amber }} />
            <span className="mg-legend-text">Confirmed delivery</span>
          </div>
        </div>
      </div>

      {/* Tooltip */}
      {tooltip && (() => {
        const TIP_W = 300; const TIP_H = 260; const GAP = 8;
        const tipLeft   = Math.min(Math.max(8, tooltip.x), window.innerWidth - TIP_W - 8);
        const below     = window.innerHeight - tooltip.barBottom >= TIP_H + GAP;
        const tipTop    = below ? tooltip.barBottom + GAP : tooltip.barTop - TIP_H - GAP;
        const arrowLeft = Math.min(Math.max(12, tooltip.x - tipLeft + 16), TIP_W - 24);
        const col       = STATUS_COLOR[tooltip.status];
        return (
          <div className="mg-tip" style={{ left: tipLeft, top: tipTop }}>
            {below
              ? <div className="mg-tip-arrow-up"   style={{ left: arrowLeft }} />
              : <div className="mg-tip-arrow-down" style={{ left: arrowLeft }} />
            }
            <div className="mg-tip-head">
              <div>
                <div className="mg-tip-job-id">{tooltip.job.id}</div>
                <div className="mg-tip-po">{tooltip.job.po_no}</div>
              </div>
              <span className="mg-tip-badge" style={{ color: col, background: col + "22" }}>
                {tooltip.status}
              </span>
            </div>
            <div className="mg-tip-customer">{tooltip.job.customer}</div>
            <div className="mg-tip-rows">
              {([
                ["Machine",  tooltip.job.machine_name],
                ["PO No",    tooltip.job.po_no],
                ["Qty",      tooltip.job.qty.toLocaleString() + " pcs"],
                ["Metres",   `${Number(tooltip.job.metres).toFixed(0)} m`],
                ["Risk",     tooltip.job.risk],
                ["Start",    fmtFull(tooltip.start)],
                ["Complete", fmtFull(tooltip.complete)],
                ["Delivery", fmtFull(tooltip.delivery)],
              ] as [string, string][]).map(([k, v]) => (
                <div key={k} className="mg-tip-row">
                  <span className="mg-tip-key">{k}</span>
                  <span
                    className="mg-tip-val"
                    style={{
                      color:      k === "Delivery" ? C.amber : k === "Risk" ? (v === "At Risk" ? "#ef4444" : v === "Slight Delay" ? "#f59e0b" : "#22c55e") : "#111827",
                      fontWeight: k === "Delivery" ? 600 : 400,
                    }}
                  >
                    {v}
                  </span>
                </div>
              ))}
            </div>
          </div>
        );
      })()}
    </div>
  );
}

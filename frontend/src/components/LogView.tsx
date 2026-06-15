import { ChangeLog } from "../api";

interface Props { logs: ChangeLog[] }

export default function LogView({ logs }: Props) {
  if (!logs.length) {
    return (
      <div className="logview-empty">
        <p>No changes recorded yet.</p>
      </div>
    );
  }
  return (
    <div className="log-list">
      {logs.map(l => (
        <div key={l.id} className="log-entry">
          <div className="log-meta">
            <span className="log-planner-tag">{l.planner}</span>
            <span className="log-sep">·</span>
            <span className="log-timestamp">{l.timestamp}</span>
            <span className="log-sep">·</span>
            <span className="log-jobid">{l.job_id}</span>
          </div>
          <p className="log-change">
            Changed <strong className="font-medium">{l.field}</strong>
          </p>
          <span className="log-diff">{l.old_value} → {l.new_value}</span>
          {l.impact && (
            <span className="log-impact">{l.impact}</span>
          )}
          <p className="log-reason">Reason: {l.reason}</p>
        </div>
      ))}
    </div>
  );
}

export const STATUS_CLS: Record<string, string> = {
  "In Queue":               "sb-inqueue",
  "Production In Progress": "sb-pip",
  "Production Hold":        "sb-hold",
  "Production Completed":   "sb-prodc",
  "QC In Progress":         "sb-qcip",
  "QC Completed":           "sb-qcc",
  "Dispatched":             "sb-dispatched",
  "Closed":                 "sb-closed",
};

export const RISK_CLS: Record<string, string> = {
  "On Track":    "rb-ontrack",
  "Slight Delay":"rb-slight",
  "At Risk":     "rb-atrisk",
};

export function StatusBadge({ label }: { label: string }) {
  return (
    <span className={`badge ${STATUS_CLS[label] ?? "sb-default"}`}>{label}</span>
  );
}

export function RiskBadge({ label }: { label: string }) {
  return (
    <span className={`badge ${RISK_CLS[label] ?? "rb-default"}`}>{label}</span>
  );
}

export function fmt(d: string | null | undefined): string {
  if (!d) return "—";
  const [y, m, day] = d.split("-");
  return `${day}/${m}/${y}`;
}

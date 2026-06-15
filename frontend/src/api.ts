const BASE = "";

// ── Auth types & helpers ───────────────────────────────────────────────────────

export interface AuthUser {
  token: string;
  name:  string;
  role:  string;
}

const TOKEN_KEY = "chromaprint_auth";

export function getAuthUser(): AuthUser | null {
  try { return JSON.parse(localStorage.getItem(TOKEN_KEY) ?? "null"); }
  catch { return null; }
}

export function setAuthUser(u: AuthUser | null) {
  if (u) localStorage.setItem(TOKEN_KEY, JSON.stringify(u));
  else   localStorage.removeItem(TOKEN_KEY);
}

export async function loginApi(username: string, password: string): Promise<AuthUser> {
  const res = await fetch(`${BASE}/auth/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ username, password }),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.detail || "Login failed");
  }
  const data = await res.json();
  const user: AuthUser = { token: data.access_token, name: data.name, role: data.role };
  setAuthUser(user);
  return user;
}

// ── Domain interfaces ──────────────────────────────────────────────────────────

export interface Job {
  id: string;
  po_no: string;
  po_style: string;
  customer: string;
  machine_id: string;
  machine_name: string;
  order_qty: number;
  excess_pct: number;
  total_qty: number;
  metres_to_produce: number;
  shift_hours: number;
  pre_prod_days: number;
  production_days: number;
  post_prod_days: number;
  timeline: {
    order_date: string;
    machine_free_date: string;
    production_start: string;
    production_end: string;
    prod_start_actual: string | null;
    prod_end_actual: string | null;
    prod_confirmed_by: string | null;
    qc_start_date: string | null;
    qc_end_date: string | null;
    qc_confirmed_by: string | null;
    dispatch_date: string | null;
    dispatch_confirmed_by: string | null;
    predicted_date: string;
    confirmed_date: string;
    confirmed_by: string;
    closed_at: string | null;
    closed_by: string | null;
    payment_date: string | null;
  };
  qc: {
    qa_passed: boolean | null;
    labels_passed: number | null;
    labels_rejected: number | null;
    rejection_reason: string | null;
    reprint_required: boolean | null;
  };
  dispatch: {
    courier_name: string | null;
    tracking_no: string | null;
    box_count: number | null;
    weight_kg: number | null;
  };
  closure: {
    payment_confirmed: boolean | null;
    invoice_no: string | null;
    payment_date: string | null;
  };
  status: string;
  status_updated_by: string | null;
  status_updated_at: string | null;
  status_note: string | null;
  priority: number;
  version: number;
  risk: "On Track" | "Slight Delay" | "At Risk";
  next_status: string | null;
  production_start: string;
  predicted_date: string;
  confirmed_date: string;
}

export interface ERPOrder {
  id: string; po_no: string; customer: string;
  label_type: string; order_qty: number;
  labels_per_metre: number; colours_required: number;
}

export interface Machine {
  id: string; name: string; speed_per_shift: number;
  unit: string; min_colours: number; max_colours: number;
  changeover_mins: number; metres_per_hour: number;
  last_job_end: string; free_from: string;
}

export interface MachineOption {
  machine_id: string; machine_name: string;
  speed_per_shift: number; metres_per_hour: number;
  daily_output: number; production_days: number;
  machine_free_from: string; pre_prod_end: string;
  production_start: string; production_end: string;
  predicted_date: string;
}

export interface CascadeImpact {
  job_id: string; customer: string;
  old_delivery: string; new_delivery: string;
  days_pushed: number; risk: string;
}

export interface AgentImpact {
  job_id: string; customer: string;
  current_delivery: string; projected_delivery: string; risk: string;
}

export interface AgentCheckResponse {
  machine: string; requested_date: string;
  conflicts: Job[]; impact: AgentImpact[];
  message: string; severity: "ok" | "warning" | "danger";
  checked_at: string;
}

export interface PredictionResult {
  prediction_id: string;
  erp: ERPOrder;
  roll_calculation: {
    metres_needed: number; excess_pct: number;
    metres_to_produce: number; pieces_delivered: number; extra_pieces: number;
  };
  shift: { shift_hours: number; metres_per_hour: number; daily_output: number; };
  selected_machine: MachineOption;
  machine_options: MachineOption[];
  timeline: {
    order_date: string; machine_free_from: string;
    pre_prod_end: string; production_start: string;
    production_end: string; predicted_date: string;
    pre_prod_days: number; production_days: number; post_prod_days: number;
  };
  cascade_preview: CascadeImpact[];
}

export interface ChangeLog {
  id: string; job_id: string; planner: string;
  field: string; old_value: string; new_value: string;
  reason: string; timestamp: string; impact: string | null;
}

export interface ChainTimeline {
  job: Job;
  change_history: ChangeLog[];
}

export interface GanttJob {
  id: string; po_no: string; customer: string;
  machine_id: string; machine_name: string;
  qty: number; start_date: string; end_date: string;
  confirmed_date: string; predicted_date: string;
  status: string; risk: string;
  order_date: string; metres: number;
  shift_hours: number; production_days: number;
  excess_pct: number; confirmed_by: string;
}

export interface JobSummary {
  "In Queue": number;
  "Production In Progress": number;
  "Production Hold": number;
  "Production Completed": number;
  "QC In Progress": number;
  "QC Completed": number;
  "Dispatched": number;
  "Closed": number;
  "Total": number;
}

export interface DailyTarget {
  id: string; machine_id: string; date: string;
  shift_hours: number; changeover_count: number;
  effective_metres: number; set_by: string; set_at: string;
}

// kept for any component that still references it
export const USER_ROLES: Record<string, string> = {
  Kumar: "planner", Priya: "planner",
  Operator1: "operator", Operator2: "operator",
  "QC Team": "qc", Dispatch: "dispatch", Sales: "sales",
};

// ── Request helper ─────────────────────────────────────────────────────────────

// _user kept for signature compatibility — JWT from localStorage is used instead
async function request<T>(path: string, _user?: string, options?: RequestInit): Promise<T> {
  const auth = getAuthUser();
  const headers: Record<string, string> = { "Content-Type": "application/json" };
  if (auth) headers["Authorization"] = `Bearer ${auth.token}`;
  const res = await fetch(`${BASE}${path}`, { headers, ...options });
  if (res.status === 401) {
    setAuthUser(null);
    window.location.reload();
    throw new Error("Session expired. Please log in again.");
  }
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.detail || `HTTP ${res.status}`);
  }
  return res.json();
}

// ── API ────────────────────────────────────────────────────────────────────────

export const api = {
  getJobs: (status?: string, showClosed?: boolean) => {
    const p = new URLSearchParams();
    if (status)     p.set("status", status);
    if (showClosed) p.set("show_closed", "true");
    return request<Job[]>(`/jobs?${p}`);
  },
  getJobSummary: () => request<JobSummary>("/jobs/summary"),
  getJob:        (id: string) => request<Job>(`/jobs/${id}`),
  getChain:      (id: string) => request<ChainTimeline>(`/jobs/${id}/chain`),
  getGantt:      ()           => request<GanttJob[]>("/gantt"),
  getErpOrders:  ()           => request<ERPOrder[]>("/erp/orders"),
  getMachines:   ()           => request<Machine[]>("/machines"),
  getLogs: (jobId?: string, planner?: string) => {
    const p = new URLSearchParams();
    if (jobId)   p.set("job_id", jobId);
    if (planner) p.set("planner", planner);
    return request<ChangeLog[]>(`/logs?${p}`);
  },
  predict: (_user: string, body: {
    po_no: string; order_date: string; shift_hours: number;
    excess_pct: number; pre_prod_days: number; post_prod_days: number;
    machine_id?: string;
  }) => request<PredictionResult>("/predict", undefined, { method: "POST", body: JSON.stringify(body) }),

  confirmPrediction: (_user: string, prediction_id: string, confirmed_date: string, reason: string) =>
    request<{ job_card_id: string; message: string; cascade_applied: number }>(
      "/predict/confirm", undefined,
      { method: "POST", body: JSON.stringify({ prediction_id, confirmed_date, reason }) }),

  agentCheck: (jobId: string, newStartDate: string, _user: string) =>
    request<AgentCheckResponse>("/agent/check", undefined,
      { method: "POST", body: JSON.stringify({ job_id: jobId, new_start_date: newStartDate }) }),

  changeJob: (jobId: string, _user: string,
    newStartDate: string | null, newConfirmedDate: string | null,
    reason: string, expectedVersion: number) =>
    request<any>(`/jobs/${jobId}/change`, undefined, {
      method: "POST",
      body: JSON.stringify({ job_id: jobId, new_start_date: newStartDate,
        new_confirmed_date: newConfirmedDate, reason, expected_version: expectedVersion }),
    }),

  operatorActual: (_user: string, body: any) =>
    request<any>("/operator/actual", undefined, { method: "POST", body: JSON.stringify(body) }),

  setDailyTarget: (_user: string, body: any) =>
    request<any>("/daily-targets", undefined, { method: "POST", body: JSON.stringify(body) }),

  getDailyTargets: (machineId?: string, date?: string) => {
    const p = new URLSearchParams();
    if (machineId) p.set("machine_id", machineId);
    if (date)      p.set("date", date);
    return request<DailyTarget[]>(`/daily-targets?${p}`);
  },

  qcUpdate:       (_user: string, body: any) =>
    request<any>("/qc/update",       undefined, { method: "POST", body: JSON.stringify(body) }),
  dispatchUpdate: (_user: string, body: any) =>
    request<any>("/dispatch/update", undefined, { method: "POST", body: JSON.stringify(body) }),
  closeJob:       (_user: string, body: any) =>
    request<any>("/closure/close",   undefined, { method: "POST", body: JSON.stringify(body) }),

  // kept for backward compat
  operatorToday: (machineId: string) => request<any>(`/operator/${machineId}/today`),
};

// Activity endpoints — period: today | week | month | year
export const activityApi = {
  operator: (operatorName?: string, period = "today") => {
    const p = new URLSearchParams({ period });
    if (operatorName) p.set("operator_name", operatorName);
    return request<any>(`/operator/activity?${p}`);
  },
  qc:       (period = "today") => request<any>(`/qc/activity?period=${period}`),
  dispatch: (period = "today") => request<any>(`/dispatch/activity?period=${period}`),
  sales:    (period = "today") => request<any>(`/sales/activity?period=${period}`),
};

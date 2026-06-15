import { useState, useEffect, useCallback } from "react";
import {
  api, loginApi, getAuthUser, setAuthUser, AuthUser,
  Job, ChangeLog, GanttJob, JobSummary,
} from "./api";
import cpLogo from "./images/cplogo.jfif";
import JobTable          from "./components/JobTable";
import GanttChart        from "./components/GanttChart";
import LogView           from "./components/LogView";
import DeliveryPredictor from "./components/DeliveryPredictor";
import ChainTimeline     from "./components/ChainTimeline";
import SummaryBar        from "./components/SummaryBar";
import OperatorView          from "./components/OperatorView";
import ScheduleChangeModal   from "./components/ScheduleChangeModal";
import QCView            from "./components/QCView";
import DispatchView      from "./components/DispatchView";
import SalesView         from "./components/SalesView";
import ChatBot           from "./components/ChatBot";

// ── Page types ─────────────────────────────────────────────────────────────────

type PlannerPage  = "management" | "predictor" | "jobtrack" | "changelog";
type RolePage     = "operator"   | "qc"        | "dispatch" | "sales";
type SidebarPage  = PlannerPage  | RolePage | "chatbot";
type ManagementTab = "dashboard" | "jobcards"  | "machines" | "operator" | "clients";

// ── Demo avatar CSS class map ─────────────────────────────────────────────────

const DEMO_AVATAR: Record<string, string> = {
  "Planner":       "av-planner",
  "Operator":      "av-operator",
  "QC Inspector":  "av-qc",
  "Dispatch Team": "av-dispatch",
  "Sales Team":    "av-sales",
};

const ROLE_LABEL: Record<string, string> = {
  planner:  "Planner",
  operator: "Operator",
  qc:       "QC Inspector",
  dispatch: "Dispatch Team",
  sales:    "Sales Team",
};

// ── Icons ──────────────────────────────────────────────────────────────────────

const IcoGrid = () => (
  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <rect x="3" y="3" width="7" height="7"/><rect x="14" y="3" width="7" height="7"/>
    <rect x="14" y="14" width="7" height="7"/><rect x="3" y="14" width="7" height="7"/>
  </svg>
);
const IcoChart = () => (
  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <line x1="18" y1="20" x2="18" y2="10"/><line x1="12" y1="20" x2="12" y2="4"/>
    <line x1="6" y1="20" x2="6" y2="14"/><line x1="2" y1="20" x2="22" y2="20"/>
  </svg>
);
const IcoList = () => (
  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <line x1="8" y1="6" x2="21" y2="6"/><line x1="8" y1="12" x2="21" y2="12"/>
    <line x1="8" y1="18" x2="21" y2="18"/><line x1="3" y1="6" x2="3.01" y2="6"/>
    <line x1="3" y1="12" x2="3.01" y2="12"/><line x1="3" y1="18" x2="3.01" y2="18"/>
  </svg>
);
const IcoClock = () => (
  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/>
  </svg>
);
const IcoWrench = () => (
  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <path d="M14.7 6.3a1 1 0 0 0 0 1.4l1.6 1.6a1 1 0 0 0 1.4 0l3.77-3.77a6 6 0 0 1-7.94 7.94l-6.91 6.91a2.12 2.12 0 0 1-3-3l6.91-6.91a6 6 0 0 1 7.94-7.94l-3.76 3.76z"/>
  </svg>
);
const IcoShield = () => (
  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/>
  </svg>
);
const IcoTruck = () => (
  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <rect x="1" y="3" width="15" height="13"/><polygon points="16 8 20 8 23 11 23 16 16 16 16 8"/>
    <circle cx="5.5" cy="18.5" r="2.5"/><circle cx="18.5" cy="18.5" r="2.5"/>
  </svg>
);
const IcoDollar = () => (
  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <line x1="12" y1="1" x2="12" y2="23"/><path d="M17 5H9.5a3.5 3.5 0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H6"/>
  </svg>
);

// ── Sidebar nav per role ───────────────────────────────────────────────────────

const PLANNER_NAV: { id: SidebarPage; label: string; Icon: () => JSX.Element }[] = [
  { id: "management", label: "Management View",    Icon: IcoGrid  },
  { id: "predictor",  label: "Delivery Predictor", Icon: IcoChart },
  { id: "jobtrack",   label: "Job Card Track",     Icon: IcoList  },
  { id: "changelog",  label: "Changelog",          Icon: IcoClock },
];

const ROLE_NAV: Record<string, { id: SidebarPage; label: string; Icon: () => JSX.Element }[]> = {
  operator: [{ id: "operator", label: "Operator View", Icon: IcoWrench }],
  qc:       [{ id: "qc",       label: "QC View",       Icon: IcoShield }],
  dispatch: [{ id: "dispatch", label: "Dispatch View", Icon: IcoTruck  }],
  sales:    [{ id: "sales",    label: "Sales View",    Icon: IcoDollar }],
};

function getNav(role: string) {
  return role === "planner" ? PLANNER_NAV : (ROLE_NAV[role] ?? []);
}

function defaultPage(role: string): SidebarPage {
  if (role === "planner") return "management";
  return (ROLE_NAV[role]?.[0]?.id ?? "management") as SidebarPage;
}

// ── Login Screen ───────────────────────────────────────────────────────────────

const DEMO_CREDENTIALS = [
  { username: "kumar",     password: "kumar123",  label: "Kumar",     role: "Planner"        },
  { username: "priya",     password: "priya123",  label: "Priya",     role: "Planner"        },
  { username: "operator1", password: "op1pass",   label: "Operator1", role: "Operator"       },
  { username: "operator2", password: "op2pass",   label: "Operator2", role: "Operator"       },
  { username: "qcteam",    password: "qcpass",    label: "QC Team",   role: "QC Inspector"   },
  { username: "dispatch",  password: "disppass",  label: "Dispatch",  role: "Dispatch Team"  },
  { username: "sales",     password: "salespass", label: "Sales",     role: "Sales Team"     },
];

function LoginScreen({ onLogin }: { onLogin: (u: AuthUser) => void }) {
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError]       = useState("");
  const [loading, setLoading]   = useState(false);
  const [showDemo, setShowDemo] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!username.trim() || !password.trim()) {
      setError("Please enter username and password.");
      return;
    }
    setLoading(true);
    setError("");
    try {
      const user = await loginApi(username.trim(), password.trim());
      onLogin(user);
    } catch (err: any) {
      setError(err.message || "Login failed.");
    } finally {
      setLoading(false);
    }
  }

  function fillDemo(cred: typeof DEMO_CREDENTIALS[0]) {
    setUsername(cred.username);
    setPassword(cred.password);
    setError("");
    setShowDemo(false);
  }

  return (
    <div className="login-page">
      <div className="login-wrapper">

        {/* Card */}
        <div className="login-card">
          <div className="login-brand">
            <img src={cpLogo} alt="Chromaprint" className="login-logo" />
            <div>
              <h1 className="login-brand-name">Chromaprint</h1>
              <p className="login-brand-sub">Production Planning Platform</p>
            </div>
          </div>

          <h2 className="login-heading">Sign in to your account</h2>

          <form onSubmit={handleSubmit} className="login-form">
            <div className="login-field">
              <label className="login-label">Username</label>
              <input
                type="text"
                value={username}
                onChange={e => setUsername(e.target.value)}
                placeholder="Enter username"
                autoFocus
                className="login-input"
              />
            </div>
            <div className="login-field">
              <label className="login-label">Password</label>
              <input
                type="password"
                value={password}
                onChange={e => setPassword(e.target.value)}
                placeholder="Enter password"
                className="login-input"
              />
            </div>

            {error && (
              <div className="login-error-box">
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="#ef4444" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <circle cx="12" cy="12" r="10"/><line x1="12" y1="8" x2="12" y2="12"/><line x1="12" y1="16" x2="12.01" y2="16"/>
                </svg>
                <p className="login-error-txt">{error}</p>
              </div>
            )}

            <button type="submit" disabled={loading} className="login-submit">
              {loading ? "Signing in…" : "Sign In"}
            </button>
          </form>
        </div>

        {/* Demo credentials */}
        <div className="demo-panel">
          <button onClick={() => setShowDemo(v => !v)} className="demo-toggle">
            <span>Demo credentials</span>
            <svg className={`demo-chevron${showDemo ? " open" : ""}`}
              width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
              <polyline points="6 9 12 15 18 9"/>
            </svg>
          </button>

          {showDemo && (
            <div className="demo-list">
              {DEMO_CREDENTIALS.map(c => (
                <button key={c.username} onClick={() => fillDemo(c)} className="demo-item">
                  <div className={`demo-avatar ${DEMO_AVATAR[c.role]}`}>
                    {c.label[0]}
                  </div>
                  <div className="demo-info">
                    <p className="demo-name">{c.label}</p>
                    <p className="demo-role">{c.role}</p>
                  </div>
                  <div className="demo-creds">
                    <p className="demo-cred">{c.username}</p>
                    <p className="demo-cred">{c.password}</p>
                  </div>
                </button>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

// ── App Root ───────────────────────────────────────────────────────────────────

export default function App() {
  const [user, setUser] = useState<AuthUser | null>(() => getAuthUser());

  function handleLogin(u: AuthUser) { setUser(u); }
  function handleSignOut() { setAuthUser(null); setUser(null); }

  if (!user) return <LoginScreen onLogin={handleLogin} />;
  return <AppShell user={user} onSignOut={handleSignOut} />;
}

// ── App Shell ──────────────────────────────────────────────────────────────────

const IcoMenu = () => (
  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
    <line x1="3" y1="6" x2="21" y2="6"/><line x1="3" y1="12" x2="21" y2="12"/><line x1="3" y1="18" x2="21" y2="18"/>
  </svg>
);

const CHATBOT_ROLES = ["planner", "sales", "operator"];

function AppShell({ user, onSignOut }: { user: AuthUser; onSignOut: () => void }) {
  const nav  = getNav(user.role);
  const [page, setPage]           = useState<SidebarPage>(() => defaultPage(user.role));
  const [sidebarOpen, setSidebar] = useState(true);
  const canChat = CHATBOT_ROLES.includes(user.role);

  useEffect(() => { setPage(defaultPage(user.role)); }, [user.role]);

  return (
    <div className="app-root">

      {/* ── Header ─────────────────────────────────────────────────────────── */}
      <header className="app-header">
        <div className="header-left">
          <div className="header-brand">
            <button onClick={() => setSidebar(v => !v)} className="header-menu-btn" title="Toggle sidebar">
              <IcoMenu />
            </button>
            <img src={cpLogo} alt="Chromaprint" className="header-logo" />
            <span className="header-name">Chromaprint</span>
          </div>
          <span className="header-sub">Production Planning &amp; Delivery Intelligence</span>
        </div>

        <div className="header-right">
          <div className="header-user">
            <div className="header-avatar">{user.name[0]}</div>
            <div className="header-user-info">
              <p className="header-user-name">{user.name}</p>
              <p className="header-user-role">{ROLE_LABEL[user.role] ?? user.role}</p>
            </div>
          </div>
          <button onClick={onSignOut} className="header-signout">Sign Out</button>
        </div>
      </header>

      <div className="app-body">

        {/* ── Sidebar ────────────────────────────────────────────────────────── */}
        <aside
          className="app-sidebar"
          style={{
            transform: sidebarOpen ? "translateX(0)" : "translateX(-100%)",
            transition: "transform 280ms cubic-bezier(0.4, 0, 0.2, 1)",
            boxShadow: sidebarOpen ? "2px 0 12px rgba(0,0,0,0.15)" : "none",
          }}>
          <nav className="sidebar-nav">
            {nav.map(({ id, label, Icon }) => {
              const active = page === id;
              return (
                <button key={id} onClick={() => setPage(id)}
                  className={`sidebar-nav-btn${active ? " active" : ""}`}>
                  <span className="sidebar-nav-icon"><Icon /></span>
                  <span>{label}</span>
                </button>
              );
            })}
            {canChat && (
              <a
                href="#chatbot"
                className={`sidebar-chat-link${page === "chatbot" ? " active" : ""}`}
                onClick={e => { e.preventDefault(); setPage("chatbot"); }}
              >
                <span className="sidebar-nav-icon">
                  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                    <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/>
                  </svg>
                </span>
                <span>AI Assistant</span>
              </a>
            )}
          </nav>
          <div className="sidebar-footer">
            <p className="sidebar-version">Chromaprint</p>
          </div>
        </aside>

        {/* ── Main content ───────────────────────────────────────────────────── */}
        <main
          className="app-main"
          style={{
            marginLeft: sidebarOpen ? "13rem" : "0",
            transition: "margin-left 280ms cubic-bezier(0.4, 0, 0.2, 1)",
          }}>
          <div className="app-content">
            {page === "management" && user.role === "planner" && <ManagementView user={user.name} />}
            {page === "predictor"  && user.role === "planner" && <PredictorPage  user={user.name} />}
            {page === "jobtrack"   && user.role === "planner" && <JobTrackPage   user={user.name} />}
            {page === "changelog"  && user.role === "planner" && <ChangelogPage />}

            {page === "operator" && <RolePage title="Operator View"  sub="Daily production targets and actuals"><OperatorView user={user.name} /></RolePage>}
            {page === "qc"       && <RolePage title="QC View"        sub="Quality control inspection and records"><QCView user={user.name} /></RolePage>}
            {page === "dispatch" && <RolePage title="Dispatch View"  sub="Shipment and courier management"><DispatchView user={user.name} /></RolePage>}
            {page === "sales"    && <RolePage title="Sales View"     sub="Order closure and payment tracking"><SalesView user={user.name} /></RolePage>}

            {page === "chatbot" && canChat && <ChatBot />}
          </div>
        </main>
      </div>
    </div>
  );
}

// ── Management View (planner only) ────────────────────────────────────────────

function ManagementView({ user }: { user: string }) {
  const [tab, setTab]         = useState<ManagementTab>("dashboard");
  const [jobs, setJobs]       = useState<Job[]>([]);
  const [gantt, setGantt]     = useState<GanttJob[]>([]);
  const [summary, setSummary] = useState<JobSummary | null>(null);
  const [chainJob, setChainJob] = useState<Job | null>(null);
  const [loading, setLoading]   = useState(true);

  const loadData = useCallback(() => {
    setLoading(true);
    Promise.all([api.getJobs(), api.getGantt(), api.getJobSummary()])
      .then(([j, g, s]) => { setJobs(j); setGantt(g); setSummary(s); })
      .catch(console.error)
      .finally(() => setLoading(false));
  }, []);

  useEffect(() => { loadData(); }, [loadData]);

  const MGMT_TABS: { id: ManagementTab; label: string }[] = [
    { id: "dashboard", label: "Dashboard" },
    { id: "jobcards",  label: "Job Cards" },
    { id: "machines",  label: "Machines"  },
    { id: "operator",  label: "Operator"  },
    { id: "clients",   label: "Clients"   },
  ];

  return (
    <div>
      <PageHeader title="Management View" sub="Production overview and operational management" />

      <div className="mgmt-tabs">
        {MGMT_TABS.map(t => (
          <button key={t.id} onClick={() => setTab(t.id)}
            className={`mgmt-tab-btn${tab === t.id ? " active" : ""}`}>
            {t.label}
          </button>
        ))}
      </div>

      {loading && tab !== "operator" && tab !== "clients" ? (
        <LoadingState />
      ) : (
        <>
          {tab === "dashboard" && summary && <DashboardPanel summary={summary} jobs={jobs} />}
          {tab === "jobcards"  && <JobTable jobs={jobs} onViewClick={setChainJob} />}
          {tab === "machines"  && <GanttChart jobs={gantt} />}
          {tab === "operator"  && <OperatorView user={user} />}
          {tab === "clients"   && <SalesView user={user} />}
        </>
      )}

      {chainJob && <ChainTimeline job={chainJob} onClose={() => setChainJob(null)} />}
    </div>
  );
}

// ── Dashboard Panel ────────────────────────────────────────────────────────────

function DashboardPanel({ summary, jobs }: { summary: JobSummary; jobs: Job[] }) {
  const atRisk  = jobs.filter(j => j.risk === "At Risk").length;
  const slight  = jobs.filter(j => j.risk === "Slight Delay").length;
  const onTrack = jobs.filter(j => j.risk === "On Track").length;

  const kpis = [
    { label: "Total Active", val: (summary["Total"] ?? 0) - (summary["Closed"] ?? 0), sub: "All live jobs",  cls: "kv-default" },
    { label: "On Track",     val: onTrack, sub: "No delay risk",  cls: "kv-green"   },
    { label: "Slight Delay", val: slight,  sub: "1–2 day slip",   cls: "kv-amber"   },
    { label: "At Risk",      val: atRisk,  sub: "> 2 day delay",  cls: "kv-red"     },
  ];

  const statuses = [
    { label: "In Queue",               count: summary["In Queue"] ?? 0,               cls: "si-inqueue"    },
    { label: "Production In Progress", count: summary["Production In Progress"] ?? 0,  cls: "si-pip"        },
    { label: "Production Hold",        count: summary["Production Hold"] ?? 0,         cls: "si-hold"       },
    { label: "Production Completed",   count: summary["Production Completed"] ?? 0,    cls: "si-prodc"      },
    { label: "QC In Progress",         count: summary["QC In Progress"] ?? 0,          cls: "si-qcip"       },
    { label: "QC Completed",           count: summary["QC Completed"] ?? 0,            cls: "si-qcc"        },
    { label: "Dispatched",             count: summary["Dispatched"] ?? 0,              cls: "si-dispatched" },
    { label: "Closed",                 count: summary["Closed"] ?? 0,                  cls: "si-closed"     },
  ];

  return (
    <div className="dashboard">
      <div className="kpi-grid">
        {kpis.map(k => (
          <div key={k.label} className="kpi-card">
            <p className="kpi-label">{k.label}</p>
            <p className={`kpi-value ${k.cls}`}>{k.val}</p>
            <p className="kpi-sub">{k.sub}</p>
          </div>
        ))}
      </div>
      <div className="status-breakdown">
        <h3 className="status-breakdown-title">Status Breakdown</h3>
        <div className="status-breakdown-grid">
          {statuses.map(s => (
            <div key={s.label} className={`status-item ${s.cls}`}>
              <p className="status-item-label">{s.label}</p>
              <p className="status-item-count">{s.count}</p>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

// ── Planner pages ──────────────────────────────────────────────────────────────

function PredictorPage({ user }: { user: string }) {
  return (
    <div>
      <PageHeader title="Delivery Predictor" sub="Predict delivery dates and create job cards from ERP orders" />
      <DeliveryPredictor planner={user} onJobCreated={() => {}} />
    </div>
  );
}

function JobTrackPage({ user }: { user: string }) {
  const [jobs, setJobs]       = useState<Job[]>([]);
  const [summary, setSummary] = useState<JobSummary | null>(null);
  const [filter, setFilter]   = useState("");
  const [viewJob, setViewJob] = useState<Job | null>(null);
  const [editJob, setEditJob] = useState<Job | null>(null);
  const [loading, setLoading] = useState(true);

  const load = useCallback(() => {
    setLoading(true);
    const showClosed = filter === "__closed__";
    const status     = !showClosed && filter ? filter : undefined;
    Promise.all([api.getJobs(status, showClosed), api.getJobSummary()])
      .then(([j, s]) => { setJobs(j); setSummary(s); })
      .catch(console.error)
      .finally(() => setLoading(false));
  }, [filter]);

  useEffect(() => { load(); }, [load]);

  return (
    <div>
      <PageHeader title="Job Card Track" sub="Track production status of all job cards" />
      {summary && <SummaryBar summary={summary} activeFilter={filter} onFilter={setFilter} />}
      {loading
        ? <LoadingState />
        : <JobTable jobs={jobs} onViewClick={setViewJob} onEditClick={setEditJob} />
      }
      {viewJob && <ChainTimeline job={viewJob} onClose={() => setViewJob(null)} />}
      {editJob && <ScheduleChangeModal job={editJob} planner={user} onClose={() => setEditJob(null)} onSaved={load} />}
    </div>
  );
}

function ChangelogPage() {
  const [logs, setLogs]       = useState<ChangeLog[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    api.getLogs().then(setLogs).catch(console.error).finally(() => setLoading(false));
  }, []);

  return (
    <div>
      <PageHeader title="Changelog" sub="Full history of all schedule and delivery changes" />
      {loading ? <LoadingState /> : <LogView logs={logs} />}
    </div>
  );
}

// ── Role page wrapper ──────────────────────────────────────────────────────────

function RolePage({ title, sub, children }: { title: string; sub: string; children: React.ReactNode }) {
  return (
    <div>
      <PageHeader title={title} sub={sub} />
      {children}
    </div>
  );
}

// ── Shared small components ────────────────────────────────────────────────────

function PageHeader({ title, sub }: { title: string; sub?: string }) {
  return (
    <div className="page-header">
      <h1 className="page-title">{title}</h1>
      {sub && <p className="page-sub">{sub}</p>}
    </div>
  );
}

function LoadingState() {
  return <p className="loading-state animate-pulse">Loading…</p>;
}

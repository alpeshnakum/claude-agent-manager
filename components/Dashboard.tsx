"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import {
  Activity,
  Users,
  ListTodo,
  History as HistoryIcon,
  CircleDollarSign,
  Search,
  Database,
  X,
  ArrowRight,
  Pause,
  Play,
  Sparkles,
  ExternalLink,
  ListChecks,
  Coins,
  Wallet,
} from "lucide-react";
import type {
  DashboardData,
  FeedItem,
  TaskListItem,
  AgentSummary,
  SessionSummary,
} from "@/lib/queries";
import {
  fmtDur,
  fmtRelative,
  fmtTokens,
  fmtTs,
  fmtTsTime,
  fmtCost,
  truncate,
  classNames,
} from "@/lib/format";
import { getPersona, PLANNER, CEO, type Persona } from "@/lib/personas";
import {
  Card,
  GlassCard,
  Avatar,
  KV,
  Pill,
  StatusDot,
  TabList,
  Empty,
  Sparkbar,
} from "./ui";

type TabId = "feed" | "tasks" | "history" | "cost" | "sessions" | "search";

const TAB_DEFS: { id: TabId; label: string; icon: React.ReactNode }[] = [
  { id: "feed", label: "Live Feed", icon: <Activity className="w-3.5 h-3.5" /> },
  { id: "tasks", label: "Tasks", icon: <ListTodo className="w-3.5 h-3.5" /> },
  { id: "history", label: "History", icon: <HistoryIcon className="w-3.5 h-3.5" /> },
  { id: "cost", label: "Cost", icon: <CircleDollarSign className="w-3.5 h-3.5" /> },
  { id: "sessions", label: "Sessions", icon: <Database className="w-3.5 h-3.5" /> },
  { id: "search", label: "Search", icon: <Search className="w-3.5 h-3.5" /> },
];

export default function Dashboard({ initial }: { initial: DashboardData }) {
  const [data, setData] = useState<DashboardData>(initial);
  const [tab, setTab] = useState<TabId>("feed");
  const [feed, setFeed] = useState<FeedItem[]>(initial.feed);
  const [paused, setPaused] = useState(false);
  const [streamState, setStreamState] = useState<"connecting" | "live" | "down">("connecting");
  const [selectedAgent, setSelectedAgent] = useState<string | null>(null);
  const [selectedTask, setSelectedTask] = useState<string | null>(null);
  const lastIdRef = useRef<number>(initial.latest_event_id);

  // SSE for live feed updates
  useEffect(() => {
    const es = new EventSource(`/api/stream?since=${lastIdRef.current}`);
    es.addEventListener("hello", () => setStreamState("live"));
    es.addEventListener("feed", (ev: MessageEvent) => {
      if (paused) return;
      try {
        const row: FeedItem = JSON.parse(ev.data);
        setFeed((cur) => {
          if (cur.some((c) => c.id === row.id)) return cur;
          const next = [...cur, row];
          // keep last 500 in memory
          if (next.length > 500) next.splice(0, next.length - 500);
          lastIdRef.current = Math.max(lastIdRef.current, row.id);
          return next;
        });
      } catch {}
    });
    es.addEventListener("error", () => setStreamState("down"));
    es.onerror = () => setStreamState("down");
    return () => es.close();
  }, [paused]);

  // Periodic refresh of structural data (agents, tasks, cost, sessions)
  useEffect(() => {
    let alive = true;
    const tick = async () => {
      try {
        const res = await fetch("/api/dashboard", { cache: "no-store" });
        if (!res.ok) return;
        const next: DashboardData = await res.json();
        if (!alive) return;
        setData((prev) => ({ ...prev, ...next, feed: prev.feed })); // keep feed driven by SSE
      } catch {}
    };
    const handle = setInterval(tick, 8000);
    return () => {
      alive = false;
      clearInterval(handle);
    };
  }, []);

  const totalTokens = data.cost.total_tokens;
  const activeAgents = useMemo(
    () => data.agents.filter((a) => a.status === "active").length,
    [data.agents]
  );
  const workingNow = useMemo(
    () => data.agents.filter((a) => a.in_progress > 0).length,
    [data.agents]
  );

  const tabsWithCounts = useMemo<typeof TAB_DEFS>(() => {
    const inProgress = data.tasks.filter((t) => t.status === "in_progress").length;
    return TAB_DEFS.map((t) => {
      if (t.id === "tasks") return { ...t };
      if (t.id === "history") return { ...t };
      if (t.id === "feed") return { ...t };
      return t;
    }).map((t) => {
      if (t.id === "tasks" && inProgress > 0) return { ...t, label: t.label };
      return t;
    });
  }, [data.tasks]);

  return (
    <main className="min-h-screen flex flex-col pt-safe">
      <TopBar
        data={data}
        streamState={streamState}
        activeAgents={activeAgents}
        workingNow={workingNow}
        totalTokens={totalTokens}
      />
      <div className="flex-1 grid grid-cols-1 lg:grid-cols-[284px_minmax(0,1fr)] gap-4 px-3 sm:px-4 pb-4 min-h-0">
        <div className="hidden lg:flex flex-col min-h-0">
          <Sidebar
            agents={data.agents}
            selectedAgent={selectedAgent}
            onSelectAgent={setSelectedAgent}
          />
        </div>
        <section className="flex flex-col min-h-0 min-w-0 glass-strong rounded-2xl shadow-glass overflow-hidden">
          <TabList tabs={tabsWithCounts} current={tab} onChange={(id) => setTab(id as TabId)} />
          <div className="flex-1 overflow-auto p-4">
            {tab === "feed" && (
              <FeedView
                feed={feed}
                root={data.project?.root}
                paused={paused}
                onPauseToggle={() => setPaused((p) => !p)}
                onOpenTask={setSelectedTask}
                onOpenAgent={setSelectedAgent}
              />
            )}
            {tab === "tasks" && (
              <TasksView tasks={data.tasks} onOpenTask={setSelectedTask} />
            )}
            {tab === "history" && (
              <HistoryView tasks={data.tasks} onOpenTask={setSelectedTask} />
            )}
            {tab === "cost" && <CostView data={data} />}
            {tab === "sessions" && <SessionsView sessions={data.sessions} />}
            {tab === "search" && <SearchView />}
          </div>
        </section>
      </div>

      {selectedAgent && (
        <AgentDetailPanel
          agentName={selectedAgent}
          data={data}
          onClose={() => setSelectedAgent(null)}
          onOpenTask={(id) => {
            setSelectedTask(id);
            setSelectedAgent(null);
          }}
        />
      )}
      {selectedTask && (
        <TaskDetailPanel
          taskId={selectedTask}
          onClose={() => setSelectedTask(null)}
        />
      )}
    </main>
  );
}

// ───────────────────────────────────────────────────────────────────────────────
// TopBar
// ───────────────────────────────────────────────────────────────────────────────
function TopBar({
  data,
  streamState,
  activeAgents,
  workingNow,
  totalTokens,
}: {
  data: DashboardData;
  streamState: "connecting" | "live" | "down";
  activeAgents: number;
  workingNow: number;
  totalTokens: number;
}) {
  const budgetPct = Math.round(data.budget.used_pct * 100);
  const budgetTone =
    data.budget.used_pct >= 1 ? "bad" : data.budget.used_pct >= 0.7 ? "warn" : "brand";
  return (
    <header className="sticky top-0 z-20 px-3 sm:px-4 pt-3 pb-3">
      <div className="glass-strong rounded-2xl shadow-glass px-3 sm:px-4 py-3">
        <div className="flex items-center justify-between gap-3 flex-wrap">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-9 h-9 shrink-0 rounded-xl bg-gradient-to-br from-brand via-brand-deep to-aurora-violet flex items-center justify-center shadow-glow">
              <Sparkles className="w-4.5 h-4.5 text-white" strokeWidth={2.2} />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <h1 className="text-sm font-semibold tracking-tight text-ink">Workforce</h1>
                <a
                  href="/"
                  className="text-[10px] text-ink-dimmer hover:text-ink-dim border border-white/10 rounded-md px-1.5 py-0.5 transition-colors"
                >
                  simple ←
                </a>
              </div>
              <ProjectSwitcher projects={data.projects} root={data.project.root} />
            </div>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <StreamBadge state={streamState} />
          </div>
        </div>

        <div className="mt-3 grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2.5">
          <Metric
            icon={<ListChecks className="w-3.5 h-3.5" />}
            label="Tasks"
            value={String(data.tasks.length)}
            sub={`${data.tasks.filter((t) => t.status === "in_progress").length} in progress`}
          />
          <Metric
            icon={<Coins className="w-3.5 h-3.5" />}
            label="Tokens"
            value={fmtTokens(totalTokens)}
            sub="all-time"
          />
          <Metric
            icon={<CircleDollarSign className="w-3.5 h-3.5" />}
            label="Est. cost"
            value={fmtCost(totalTokens)}
            sub="blended rate"
          />
          <Metric
            icon={<Users className="w-3.5 h-3.5" />}
            label="Active agents"
            value={`${activeAgents}/${data.agents.length}`}
            sub={
              <span className="inline-flex items-center gap-1.5">
                {workingNow > 0 && <StatusDot state="working" pulse />}
                <span className="font-mono">{workingNow}</span> working
              </span>
            }
          />
          <Metric
            icon={<Wallet className="w-3.5 h-3.5" />}
            label="Budget today"
            value={`${budgetPct}%`}
            sub={`${fmtCost(data.budget.today_tokens)} / $${data.budget.daily_limit.toFixed(0)}`}
            bar={{ pct: Math.min(100, budgetPct), tone: budgetTone }}
          />
        </div>
      </div>
    </header>
  );
}

function ProjectSwitcher({
  projects,
  root,
}: {
  projects: DashboardData["projects"];
  root: string;
}) {
  if (!projects || projects.length <= 1) {
    return (
      <p className="text-[11px] text-ink-dimmer truncate max-w-[300px] sm:max-w-[440px] font-mono">
        {root}
      </p>
    );
  }
  return (
    <div className="relative inline-flex items-center mt-0.5">
      <select
        aria-label="Switch project"
        value={root}
        onChange={(e) => {
          const next = e.target.value;
          if (next && next !== root) {
            const u = new URL(window.location.href);
            u.searchParams.set("root", next);
            window.location.href = u.toString();
          }
        }}
        className="appearance-none bg-transparent text-[11px] text-ink-dimmer hover:text-ink-dim font-mono pr-4 cursor-pointer focus:outline-none truncate max-w-[300px] sm:max-w-[440px]"
      >
        {projects.map((p) => (
          <option key={p.root} value={p.root} className="bg-bg-panel text-ink">
            {p.label} — {p.root}
          </option>
        ))}
      </select>
    </div>
  );
}

function Metric({
  icon,
  label,
  value,
  sub,
  bar,
}: {
  icon: React.ReactNode;
  label: string;
  value: React.ReactNode;
  sub?: React.ReactNode;
  bar?: { pct: number; tone: "brand" | "warn" | "bad" };
}) {
  const barColor = {
    brand: "bg-brand",
    warn: "bg-warn",
    bad: "bg-bad",
  }[bar?.tone ?? "brand"];
  return (
    <div className="glass-soft rounded-xl px-3 py-2.5 transition-colors hover:bg-white/[0.04]">
      <div className="flex items-center gap-1.5 text-ink-dimmer">
        <span className="text-brand-hi/70">{icon}</span>
        <span className="text-[10px] uppercase tracking-wider font-semibold">{label}</span>
      </div>
      <div className="mt-1 text-xl sm:text-2xl font-semibold text-ink font-mono tabular-nums leading-none">
        {value}
      </div>
      {sub && <div className="mt-1 text-[11px] text-ink-dimmer">{sub}</div>}
      {bar && (
        <div className="mt-1.5 h-1 rounded-full bg-white/5 overflow-hidden">
          <div
            className={classNames("h-full rounded-full transition-all", barColor)}
            style={{ width: `${bar.pct}%` }}
          />
        </div>
      )}
    </div>
  );
}

function StreamBadge({ state }: { state: "connecting" | "live" | "down" }) {
  const cfg = {
    connecting: { dot: "warn" as const, label: "Connecting" },
    live: { dot: "ok" as const, label: "Live" },
    down: { dot: "bad" as const, label: "Disconnected" },
  }[state];
  return (
    <div className="flex items-center gap-2 px-2.5 py-1.5 rounded-xl glass-soft">
      <StatusDot state={cfg.dot} pulse={state === "live" || state === "connecting"} />
      <span className="text-[11px] text-ink-dim font-medium">{cfg.label}</span>
    </div>
  );
}

// ───────────────────────────────────────────────────────────────────────────────
// Sidebar: agent list
// ───────────────────────────────────────────────────────────────────────────────
function Sidebar({
  agents,
  selectedAgent,
  onSelectAgent,
}: {
  agents: AgentSummary[];
  selectedAgent: string | null;
  onSelectAgent: (name: string) => void;
}) {
  const active = agents.filter((a) => a.status === "active");
  const archived = agents.filter((a) => a.status === "archived");
  return (
    <aside className="flex flex-col min-h-0 glass rounded-2xl shadow-glass overflow-hidden">
      <div className="px-4 pt-4 pb-2 flex items-center gap-2">
        <Users className="w-3.5 h-3.5 text-brand-hi/70" />
        <span className="text-[11px] uppercase tracking-wider text-ink-dim font-semibold">
          Agents (<span className="font-mono">{active.length}</span>)
        </span>
      </div>
      <div className="flex-1 overflow-auto px-2 pb-3 space-y-1">
        {active.map((a) => (
          <AgentRow
            key={a.name}
            agent={a}
            selected={selectedAgent === a.name}
            onClick={() => onSelectAgent(a.name)}
          />
        ))}
        {archived.length > 0 && (
          <>
            <div className="px-2 pt-4 pb-1 text-[10px] uppercase tracking-wider text-ink-dimmer font-semibold">
              Archived
            </div>
            {archived.map((a) => (
              <AgentRow
                key={a.name}
                agent={a}
                selected={selectedAgent === a.name}
                onClick={() => onSelectAgent(a.name)}
              />
            ))}
          </>
        )}
      </div>
    </aside>
  );
}

function AgentRow({
  agent,
  selected,
  onClick,
}: {
  agent: AgentSummary;
  selected: boolean;
  onClick: () => void;
}) {
  const persona = getPersona(agent.name);
  const state =
    agent.status === "archived"
      ? "archived"
      : agent.in_progress > 0
      ? "working"
      : agent.tasks > 0
      ? "active"
      : "idle";
  return (
    <button
      type="button"
      onClick={onClick}
      className={classNames(
        "relative w-full text-left pl-3 pr-3 py-2 rounded-xl border transition-colors cursor-pointer group",
        selected
          ? "border-brand/40 bg-brand/10"
          : "border-transparent hover:bg-white/[0.04]"
      )}
    >
      {selected && (
        <span className="absolute left-0 top-1.5 bottom-1.5 w-0.5 rounded-full bg-gradient-to-b from-brand to-aurora-violet" />
      )}
      <div className="flex items-center gap-2.5">
        <Avatar persona={persona} size={28} className={agent.status === "archived" ? "opacity-50" : undefined} />
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-1.5">
            <span className="text-sm font-medium text-ink truncate">{persona.name}</span>
            <StatusDot state={state as any} pulse={state === "working"} />
          </div>
          <div className="flex items-center justify-between text-[11px] text-ink-dimmer">
            <span className="truncate">{persona.role}</span>
            <span className="font-mono tabular-nums pl-2 shrink-0">
              {agent.tasks ? `${agent.tasks} · ${fmtTokens(agent.tokens)}` : "—"}
            </span>
          </div>
        </div>
      </div>
    </button>
  );
}

// ───────────────────────────────────────────────────────────────────────────────
// Feed
// ───────────────────────────────────────────────────────────────────────────────
function FeedView({
  feed,
  root,
  paused,
  onPauseToggle,
  onOpenTask,
  onOpenAgent,
}: {
  feed: FeedItem[];
  root?: string;
  paused: boolean;
  onPauseToggle: () => void;
  onOpenTask: (id: string) => void;
  onOpenAgent: (name: string) => void;
}) {
  const items = useMemo(() => [...feed].reverse(), [feed]); // newest first
  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between">
        <h2 className="text-sm font-semibold flex items-center gap-2 text-ink">
          <Activity className="w-4 h-4 text-brand" />
          Internal team conversation
        </h2>
        <button
          type="button"
          onClick={onPauseToggle}
          aria-label={paused ? "Resume live feed" : "Pause live feed"}
          className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-[11px] rounded-xl glass-soft hover:bg-white/[0.06] text-ink-dim transition-colors cursor-pointer"
        >
          {paused ? <Play className="w-3 h-3" /> : <Pause className="w-3 h-3" />}
          {paused ? "Resume" : "Pause"}
        </button>
      </div>
      {items.length === 0 ? (
        <Empty
          title="No events yet"
          hint={`Start a Claude Code session in ${root || "your project"} and ask the Planner for something.`}
        />
      ) : (
        <ol className="space-y-2">
          {items.map((ev) => (
            <FeedRow
              key={ev.id}
              ev={ev}
              onOpenTask={onOpenTask}
              onOpenAgent={onOpenAgent}
            />
          ))}
        </ol>
      )}
    </div>
  );
}

function FeedRow({
  ev,
  onOpenTask,
  onOpenAgent,
}: {
  ev: FeedItem;
  onOpenTask: (id: string) => void;
  onOpenAgent: (name: string) => void;
}) {
  const meta = describeEvent(ev);
  const persona = meta.avatar;
  return (
    <li className="fade-up grid grid-cols-[64px_minmax(0,1fr)] gap-3 px-3 py-2.5 rounded-xl glass-soft hover:bg-white/[0.05] transition-colors">
      <div className="flex flex-col text-[11px] text-ink-dimmer font-mono">
        <span>{fmtTsTime(ev.ts)}</span>
        <span className="text-ink-dimmer/70">{fmtRelative(ev.ts)}</span>
      </div>
      <div className="min-w-0 flex gap-2.5">
        {persona && <Avatar persona={persona} size={28} className="mt-0.5" />}
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2 text-xs mb-0.5">
            <Pill tone={meta.tone}>{meta.label}</Pill>
            {meta.from && (
              <>
                <button
                  type="button"
                  onClick={() => meta.fromSlug && onOpenAgent(meta.fromSlug)}
                  className="text-ink font-medium hover:text-brand-hi transition-colors cursor-pointer"
                >
                  {meta.from}
                </button>
                <ArrowRight className="w-3 h-3 text-ink-dimmer" />
              </>
            )}
            {meta.to && (
              <button
                type="button"
                onClick={() => meta.toSlug && onOpenAgent(meta.toSlug)}
                className="text-ink font-medium hover:text-brand-hi transition-colors cursor-pointer"
              >
                {meta.to}
              </button>
            )}
            {ev.tokens ? (
              <span className="text-[11px] text-ink-dimmer font-mono">
                {fmtTokens(ev.tokens)} · {fmtDur(ev.duration_ms)}
              </span>
            ) : null}
          </div>
          <p className="text-sm text-ink-dim leading-relaxed">
            {truncate(meta.body, 320)}
          </p>
          {ev.task_id && (
            <button
              type="button"
              onClick={() => onOpenTask(ev.task_id!)}
              className="mt-2 inline-flex items-center gap-1 text-[11px] text-brand hover:text-brand-hi transition-colors cursor-pointer"
            >
              View full task
              <ExternalLink className="w-3 h-3" />
            </button>
          )}
        </div>
      </div>
    </li>
  );
}

function describeEvent(ev: FeedItem): {
  label: string;
  tone: "neutral" | "ok" | "warn" | "bad" | "brand";
  from?: string;
  to?: string;
  fromSlug?: string;
  toSlug?: string;
  avatar?: Persona;
  body: string;
} {
  switch (ev.kind) {
    case "user_prompt":
      return {
        label: "CEO → Planner",
        tone: "brand",
        avatar: CEO,
        body: ev.text || "(empty prompt)",
      };
    case "spawn": {
      const target = getPersona(ev.agent);
      return {
        label: "Planner → " + (target.name || "?"),
        tone: "brand",
        from: PLANNER.name,
        to: target.name,
        toSlug: ev.agent || undefined,
        avatar: PLANNER,
        body: ev.brief || "(brief omitted)",
      };
    }
    case "report": {
      const source = getPersona(ev.agent);
      return {
        label: (source.name || "?") + " → Planner",
        tone: ev.report && /FAIL|BUG|FOUND|issues|critical/i.test(ev.report) ? "warn" : "ok",
        from: source.name,
        fromSlug: ev.agent || undefined,
        to: PLANNER.name,
        avatar: source,
        body: ev.report || "(no report)",
      };
    }
    case "hire":
      return {
        label: "HIRED",
        tone: "ok",
        avatar: ev.agent ? getPersona(ev.agent) : undefined,
        body: `Hired ${ev.agent}. File: ${ev.text || "—"}`,
      };
    case "fire":
      return {
        label: "ARCHIVED",
        tone: "warn",
        avatar: ev.agent ? getPersona(ev.agent) : undefined,
        body: `Archived ${ev.agent}. File: ${ev.text || "—"}`,
      };
    case "tool_use":
      return {
        label: ev.tool || "tool",
        tone: "neutral",
        avatar: ev.agent ? getPersona(ev.agent) : undefined,
        body: ev.text || "(no detail)",
      };
    case "stop":
      return { label: "Subagent stopped", tone: "neutral", body: ev.text || "" };
    case "session_start":
      return { label: "Session start", tone: "neutral", body: ev.text || "" };
    case "session_end":
      return { label: "Session end", tone: "neutral", body: "" };
    case "note":
      return { label: "Note", tone: "neutral", body: ev.text || "" };
    default:
      return { label: ev.kind, tone: "neutral", body: ev.text || "" };
  }
}

// ───────────────────────────────────────────────────────────────────────────────
// Tasks
// ───────────────────────────────────────────────────────────────────────────────
function TasksView({
  tasks,
  onOpenTask,
}: {
  tasks: TaskListItem[];
  onOpenTask: (id: string) => void;
}) {
  const open = tasks.filter((t) => t.status === "in_progress");
  const closed = tasks.filter((t) => t.status !== "in_progress").slice(0, 30);
  return (
    <div className="space-y-4">
      <Card
        title={
          <span className="inline-flex items-center gap-2">
            <ListTodo className="w-4 h-4 text-brand" /> Open tasks
          </span>
        }
      >
        {open.length === 0 ? (
          <Empty title="No tasks in progress" />
        ) : (
          <TaskTable rows={open} onOpenTask={onOpenTask} highlightInProgress />
        )}
      </Card>
      <Card title="Recently completed">
        {closed.length === 0 ? (
          <Empty title="Nothing completed yet" />
        ) : (
          <TaskTable rows={closed} onOpenTask={onOpenTask} />
        )}
      </Card>
    </div>
  );
}

function TaskTable({
  rows,
  onOpenTask,
  highlightInProgress = false,
}: {
  rows: TaskListItem[];
  onOpenTask: (id: string) => void;
  highlightInProgress?: boolean;
}) {
  return (
    <div className="overflow-x-auto -mx-4 px-4">
      <table className="w-full text-sm min-w-[640px]">
        <thead>
          <tr className="text-[10px] uppercase tracking-wider text-ink-dimmer">
            <th className="text-left font-medium pb-2 pr-2">When</th>
            <th className="text-left font-medium pb-2 pr-2">Agent</th>
            <th className="text-left font-medium pb-2 pr-2">Brief</th>
            <th className="text-right font-medium pb-2 pr-2">Tokens</th>
            <th className="text-right font-medium pb-2 pr-2">Dur</th>
            <th className="text-right font-medium pb-2">Status</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-white/5">
          {rows.map((t) => {
            const persona = getPersona(t.agent);
            return (
              <tr
                key={t.id}
                onClick={() => onOpenTask(t.id)}
                className={classNames(
                  "cursor-pointer hover:bg-white/[0.04] transition-colors",
                  highlightInProgress && t.status === "in_progress" && "bg-brand/[0.06]"
                )}
              >
                <td className="py-2 pr-2 text-ink-dim whitespace-nowrap text-xs font-mono">
                  {fmtTs(t.started_at)}
                </td>
                <td className="py-2 pr-2 text-ink whitespace-nowrap font-medium text-xs">
                  <span className="inline-flex items-center gap-1.5">
                    <Avatar persona={persona} size={18} />
                    {persona.name}
                  </span>
                </td>
                <td className="py-2 pr-2 text-ink-dim max-w-[440px]">
                  <span className="line-clamp-2 leading-snug">{truncate(t.brief, 200)}</span>
                </td>
                <td className="py-2 pr-2 text-right font-mono tabular-nums text-ink-dim text-xs">
                  {fmtTokens(t.tokens)}
                </td>
                <td className="py-2 pr-2 text-right font-mono tabular-nums text-ink-dim text-xs">
                  {fmtDur(t.duration_ms)}
                </td>
                <td className="py-2 text-right">
                  <TaskStatusPill task={t} />
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

function TaskStatusPill({ task }: { task: TaskListItem }) {
  if (task.status === "in_progress") return <Pill tone="brand">in progress</Pill>;
  if (task.outcome === "issues") return <Pill tone="warn">issues</Pill>;
  if (task.outcome === "ok") return <Pill tone="ok">done</Pill>;
  return <Pill tone="neutral">done</Pill>;
}

// ───────────────────────────────────────────────────────────────────────────────
// History (just all tasks)
// ───────────────────────────────────────────────────────────────────────────────
function HistoryView({
  tasks,
  onOpenTask,
}: {
  tasks: TaskListItem[];
  onOpenTask: (id: string) => void;
}) {
  return (
    <Card
      title={
        <span className="inline-flex items-center gap-2">
          <HistoryIcon className="w-4 h-4 text-brand" /> Full task history
        </span>
      }
      accessory={<span className="text-[11px] text-ink-dimmer font-mono">{tasks.length} rows</span>}
    >
      {tasks.length === 0 ? (
        <Empty title="No history yet" />
      ) : (
        <TaskTable rows={tasks} onOpenTask={onOpenTask} />
      )}
    </Card>
  );
}

// ───────────────────────────────────────────────────────────────────────────────
// Cost
// ───────────────────────────────────────────────────────────────────────────────
function CostView({ data }: { data: DashboardData }) {
  const days = [...data.cost.by_day].reverse();
  const dayValues = days.map((d) => d.tokens);
  const dayMax = Math.max(1, ...dayValues);
  return (
    <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
      <GlassCard ring className="lg:col-span-1">
        <div className="px-4 py-3 border-b border-white/8">
          <h2 className="text-sm font-semibold text-ink tracking-wide">Totals</h2>
        </div>
        <div className="p-4 space-y-3">
          <KV k="Tokens" v={fmtTokens(data.cost.total_tokens)} />
          <KV k="Est. cost" v={fmtCost(data.cost.total_tokens)} />
          <KV k="Agents used" v={data.cost.by_agent.length} />
          <KV k="Days" v={data.cost.by_day.length} />
          <p className="text-[10px] text-ink-dimmer pt-2 leading-relaxed">
            Cost = tokens × blended sonnet rate. Override
            <code className="text-ink font-mono"> WORKFORCE_COST_PER_MTOK</code> for exact pricing.
          </p>
        </div>
      </GlassCard>
      <Card
        title="By agent"
        className="lg:col-span-2"
        accessory={<span className="text-[11px] text-ink-dimmer">spend ranked</span>}
      >
        {data.cost.by_agent.length === 0 ? (
          <Empty title="No spend recorded yet" />
        ) : (
          <ul className="space-y-2.5">
            {data.cost.by_agent.map((b) => {
              const persona = getPersona(b.agent);
              const share =
                data.cost.total_tokens > 0
                  ? Math.round((b.tokens / data.cost.total_tokens) * 100)
                  : 0;
              return (
                <li key={b.agent} className="space-y-1">
                  <div className="flex items-center justify-between gap-3 text-xs">
                    <span className="inline-flex items-center gap-2 min-w-0">
                      <Avatar persona={persona} size={20} />
                      <span className="text-ink font-medium truncate">{persona.name}</span>
                      <span className="text-ink-dimmer truncate hidden sm:inline">{persona.role}</span>
                    </span>
                    <span className="flex items-center gap-3 shrink-0 font-mono tabular-nums text-ink-dim">
                      <span title="tasks">{b.n}t</span>
                      <span title="tokens">{fmtTokens(b.tokens)}</span>
                      <span className="text-ink" title="cost">{fmtCost(b.tokens)}</span>
                      <span title="runtime" className="hidden sm:inline">{fmtDur(b.duration_ms)}</span>
                    </span>
                  </div>
                  <div className="flex items-center gap-2">
                    <div className="flex-1 h-1.5 rounded-full bg-white/5 overflow-hidden">
                      <div
                        className="h-full rounded-full bg-brand/50"
                        style={{ width: `${share}%` }}
                      />
                    </div>
                    <span className="text-[10px] text-ink-dimmer font-mono tabular-nums w-8 text-right">
                      {share}%
                    </span>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </Card>
      <Card title="By day (last 30)" className="lg:col-span-3">
        {days.length === 0 ? (
          <Empty title="No activity in the last 30 days" />
        ) : (
          <div className="space-y-3">
            <div className="flex items-end gap-2 overflow-x-auto pb-2">
              {days.map((d) => (
                <div key={d.day} className="flex flex-col items-center gap-1 min-w-[44px]">
                  <Sparkbar values={[d.tokens]} max={dayMax} height={96} />
                  <span className="text-[10px] text-ink-dimmer font-mono tabular-nums">
                    {d.day.slice(5)}
                  </span>
                  <span className="text-[10px] text-ink-dim font-mono tabular-nums">
                    {fmtTokens(d.tokens)}
                  </span>
                </div>
              ))}
            </div>
          </div>
        )}
      </Card>
    </div>
  );
}

// ───────────────────────────────────────────────────────────────────────────────
// Sessions
// ───────────────────────────────────────────────────────────────────────────────
function SessionsView({ sessions }: { sessions: SessionSummary[] }) {
  return (
    <Card title="Sessions" accessory={<span className="text-[11px] text-ink-dimmer font-mono">{sessions.length}</span>}>
      {sessions.length === 0 ? (
        <Empty title="No sessions yet" />
      ) : (
        <div className="overflow-x-auto -mx-4 px-4">
          <table className="w-full text-sm min-w-[560px]">
            <thead>
              <tr className="text-[10px] uppercase tracking-wider text-ink-dimmer">
                <th className="text-left font-medium pb-2">Started</th>
                <th className="text-left font-medium pb-2">Session ID</th>
                <th className="text-right font-medium pb-2">Tasks</th>
                <th className="text-right font-medium pb-2">Tokens</th>
                <th className="text-right font-medium pb-2">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/5">
              {sessions.map((s) => (
                <tr key={s.id} className="hover:bg-white/[0.04] transition-colors">
                  <td className="py-2 text-ink-dim font-mono tabular-nums text-xs whitespace-nowrap">
                    {fmtTs(s.started_at)}
                  </td>
                  <td className="py-2 text-ink font-mono text-xs">{s.id.slice(0, 24)}</td>
                  <td className="py-2 text-right text-ink-dim font-mono tabular-nums">{s.task_count}</td>
                  <td className="py-2 text-right text-ink-dim font-mono tabular-nums">
                    {fmtTokens(s.total_tokens)}
                  </td>
                  <td className="py-2 text-right">
                    {s.ended_at ? <Pill tone="neutral">ended</Pill> : <Pill tone="ok">open</Pill>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </Card>
  );
}

// ───────────────────────────────────────────────────────────────────────────────
// Search
// ───────────────────────────────────────────────────────────────────────────────
function SearchView() {
  const [q, setQ] = useState("");
  const [results, setResults] = useState<any[]>([]);
  const [loading, setLoading] = useState(false);
  const [touched, setTouched] = useState(false);

  useEffect(() => {
    let alive = true;
    if (!q.trim()) {
      setResults([]);
      return;
    }
    setLoading(true);
    const h = setTimeout(async () => {
      try {
        const res = await fetch(`/api/search?q=${encodeURIComponent(q.trim())}&limit=80`);
        const j = await res.json();
        if (!alive) return;
        setResults(j.results || []);
        setTouched(true);
      } finally {
        if (alive) setLoading(false);
      }
    }, 220);
    return () => {
      alive = false;
      clearTimeout(h);
    };
  }, [q]);

  return (
    <Card
      title={
        <span className="inline-flex items-center gap-2">
          <Search className="w-4 h-4 text-brand" /> Search history
        </span>
      }
    >
      <div className="space-y-3">
        <div className="relative">
          <Search className="w-4 h-4 text-ink-dimmer absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            autoFocus
            type="search"
            placeholder="Search briefs and reports (e.g. razorpay, health, login)…"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            className="w-full glass-soft rounded-xl pl-9 pr-3 py-2.5 text-sm text-ink placeholder:text-ink-dimmer focus:outline-none focus:border-brand/60 transition-colors"
          />
        </div>
        {loading && <p className="text-xs text-ink-dimmer">Searching…</p>}
        {!loading && touched && results.length === 0 && (
          <Empty title={`No matches for "${q}"`} />
        )}
        <ul className="space-y-2">
          {results.map((r) => (
            <li
              key={r.id}
              className="px-3 py-2.5 rounded-xl glass-soft hover:bg-white/[0.05] transition-colors"
            >
              <div className="flex items-center gap-2 text-[11px] text-ink-dimmer mb-1">
                <span className="font-mono tabular-nums">{fmtTs(r.ts)}</span>
                <Pill tone="neutral">{r.kind}</Pill>
                {r.agent && <span className="text-ink-dim">{getPersona(r.agent).name}</span>}
              </div>
              <p
                className="text-sm text-ink-dim leading-relaxed [&_mark]:bg-brand/30 [&_mark]:text-ink [&_mark]:rounded [&_mark]:px-0.5"
                dangerouslySetInnerHTML={{
                  __html: r.hit_text || r.hit_brief || r.hit_report || "",
                }}
              />
            </li>
          ))}
        </ul>
      </div>
    </Card>
  );
}

// ───────────────────────────────────────────────────────────────────────────────
// Side panels
// ───────────────────────────────────────────────────────────────────────────────
function SidePanel({
  title,
  onClose,
  children,
}: {
  title: React.ReactNode;
  onClose: () => void;
  children: React.ReactNode;
}) {
  return (
    <div className="fixed inset-0 z-30 flex justify-end">
      <button
        type="button"
        onClick={onClose}
        aria-label="Close panel"
        className="flex-1 bg-black/50 backdrop-blur-sm cursor-pointer"
      />
      <aside className="w-full sm:w-[560px] max-w-full glass-strong border-l border-white/10 flex flex-col pt-safe pb-safe shadow-glass">
        <header className="px-5 py-3 border-b border-white/8 flex items-center justify-between">
          <h3 className="text-sm font-semibold flex items-center gap-2 text-ink">{title}</h3>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close panel"
            className="p-1 rounded-lg text-ink-dim hover:text-ink hover:bg-white/[0.06] transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </header>
        <div className="flex-1 overflow-auto p-5 space-y-4">{children}</div>
      </aside>
    </div>
  );
}

function AgentDetailPanel({
  agentName,
  data,
  onClose,
  onOpenTask,
}: {
  agentName: string;
  data: DashboardData;
  onClose: () => void;
  onOpenTask: (id: string) => void;
}) {
  const agent = data.agents.find((a) => a.name === agentName);
  const tasks = data.tasks.filter((t) => t.agent === agentName).slice(0, 50);
  if (!agent) return null;
  const persona = getPersona(agent.name);
  return (
    <SidePanel
      title={
        <span className="inline-flex items-center gap-2">
          <Avatar persona={persona} size={24} />
          {persona.name}
          <StatusDot
            state={agent.status === "archived" ? "archived" : agent.in_progress > 0 ? "working" : "active"}
            pulse={agent.in_progress > 0}
          />
        </span>
      }
      onClose={onClose}
    >
      <GlassCard ring>
        <div className="p-4 flex items-center gap-3">
          <Avatar persona={persona} size={48} />
          <div className="min-w-0">
            <p className="text-base font-semibold text-ink truncate">{persona.name}</p>
            <p className="text-xs text-ink-dim truncate">{persona.role}</p>
          </div>
        </div>
      </GlassCard>
      <Card title="Profile">
        <div className="space-y-2">
          <KV k="Persona" v={agent.role_summary || "—"} />
          <KV k="Status" v={agent.status} />
          <KV k="Hired" v={fmtRelative(agent.hired_at)} />
          {agent.archived_at && <KV k="Archived" v={fmtRelative(agent.archived_at)} />}
          <KV k="Last active" v={fmtRelative(agent.last_active)} />
        </div>
      </Card>
      <Card title="Stats">
        <div className="grid grid-cols-2 gap-3">
          <KV k="Tasks" v={agent.tasks} />
          <KV k="In progress" v={agent.in_progress} />
          <KV k="Tokens" v={fmtTokens(agent.tokens)} />
          <KV k="Cost" v={fmtCost(agent.tokens)} />
        </div>
      </Card>
      <Card title="Recent tasks">
        {tasks.length === 0 ? (
          <Empty title="No tasks for this agent yet" />
        ) : (
          <ul className="space-y-2">
            {tasks.map((t) => (
              <li
                key={t.id}
                onClick={() => onOpenTask(t.id)}
                className="px-3 py-2 rounded-xl glass-soft cursor-pointer hover:bg-white/[0.05] transition-colors"
              >
                <div className="flex items-center justify-between text-[11px] text-ink-dimmer mb-1">
                  <span className="font-mono">{fmtTs(t.started_at)}</span>
                  <TaskStatusPill task={t} />
                </div>
                <p className="text-sm text-ink-dim line-clamp-2">
                  {truncate(t.brief, 200)}
                </p>
                <div className="mt-1 flex items-center gap-3 text-[11px] text-ink-dimmer font-mono">
                  <span>{fmtTokens(t.tokens)}</span>
                  <span>{fmtDur(t.duration_ms)}</span>
                </div>
              </li>
            ))}
          </ul>
        )}
      </Card>
    </SidePanel>
  );
}

function TaskDetailPanel({
  taskId,
  onClose,
}: {
  taskId: string;
  onClose: () => void;
}) {
  const [state, setState] = useState<{ task: TaskListItem; events: FeedItem[] } | null>(
    null
  );
  const [err, setErr] = useState<string | null>(null);
  useEffect(() => {
    let alive = true;
    fetch(`/api/task/${taskId}`)
      .then((r) => r.json())
      .then((j) => {
        if (!alive) return;
        if (j.error) setErr(j.error);
        else setState(j);
      })
      .catch((e) => alive && setErr(String(e)));
    return () => {
      alive = false;
    };
  }, [taskId]);

  return (
    <SidePanel
      title={
        <span className="inline-flex items-center gap-2">
          <Sparkles className="w-3.5 h-3.5 text-brand" /> Task
          <code className="text-[11px] text-ink-dim font-mono">{taskId.slice(0, 10)}</code>
        </span>
      }
      onClose={onClose}
    >
      {err && <p className="text-sm text-bad">{err}</p>}
      {!state && !err && <p className="text-sm text-ink-dim">Loading…</p>}
      {state && (
        <>
          <Card title="Summary">
            <div className="space-y-2">
              <KV
                k="Agent"
                v={
                  <span className="inline-flex items-center gap-1.5">
                    <Avatar persona={getPersona(state.task.agent)} size={18} />
                    {getPersona(state.task.agent).name}
                  </span>
                }
              />
              <KV k="Status" v={<TaskStatusPill task={state.task} />} />
              <KV k="Started" v={fmtTs(state.task.started_at)} />
              <KV k="Ended" v={state.task.ended_at ? fmtTs(state.task.ended_at) : "—"} />
              <KV k="Tokens" v={fmtTokens(state.task.tokens)} />
              <KV k="Duration" v={fmtDur(state.task.duration_ms)} />
              <KV k="Cost" v={fmtCost(state.task.tokens)} />
            </div>
          </Card>
          <Card title="Brief">
            <pre className="whitespace-pre-wrap text-xs text-ink-dim leading-relaxed font-mono">
              {state.task.brief}
            </pre>
          </Card>
          {state.task.report && (
            <Card title="Report">
              <pre className="whitespace-pre-wrap text-xs text-ink leading-relaxed font-mono">
                {state.task.report}
              </pre>
            </Card>
          )}
          {state.events.length > 0 && (
            <Card title="Linked events">
              <ul className="space-y-2">
                {state.events.map((e) => (
                  <li key={e.id} className="text-[11px] text-ink-dim">
                    <span className="font-mono tabular-nums text-ink-dimmer">{fmtTs(e.ts)}</span>{" "}
                    <Pill tone="neutral">{e.kind}</Pill> {truncate(e.text || e.brief || e.report, 160)}
                  </li>
                ))}
              </ul>
            </Card>
          )}
        </>
      )}
    </SidePanel>
  );
}

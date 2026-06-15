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
  Bot,
  ArrowRight,
  Pause,
  Play,
  Sparkles,
  ExternalLink,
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
import { Card, KV, Pill, StatusDot, TabList, Empty, Sparkbar } from "./ui";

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
      <div className="flex-1 grid grid-cols-1 lg:grid-cols-[280px_minmax(0,1fr)] gap-0 min-h-0">
        <div className="hidden lg:flex flex-col min-h-0">
          <Sidebar
            agents={data.agents}
            selectedAgent={selectedAgent}
            onSelectAgent={setSelectedAgent}
          />
        </div>
        <section className="flex flex-col min-h-0 min-w-0 lg:border-l border-bg-border">
          <TabList tabs={tabsWithCounts} current={tab} onChange={(id) => setTab(id as TabId)} />
          <div className="flex-1 overflow-auto p-4">
            {tab === "feed" && (
              <FeedView
                feed={feed}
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
  return (
    <header className="flex items-center justify-between gap-3 px-3 sm:px-6 py-3 border-b border-bg-border bg-bg-panel/70 backdrop-blur sticky top-0 z-20">
      <div className="flex items-center gap-3 min-w-0">
        <div className="w-7 h-7 shrink-0 rounded-md bg-gradient-to-br from-brand to-brand/40 flex items-center justify-center">
          <Bot className="w-4 h-4 text-bg" strokeWidth={2.4} />
        </div>
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <h1 className="text-sm font-semibold tracking-tight">Workforce</h1>
            <a href="/" className="text-[10px] text-ink-dimmer hover:text-ink-dim border border-bg-border rounded px-1.5 py-0.5">simple ←</a>
          </div>
          <p className="text-[11px] text-ink-dimmer truncate max-w-[300px] sm:max-w-[440px]">
            {data.project.root}
          </p>
        </div>
      </div>
      <div className="flex items-center gap-3 sm:gap-5 shrink-0">
        <div className="hidden sm:contents">
          <Stat label="Active" value={`${activeAgents}/${data.agents.length}`} />
          <Stat
            label="Working"
            value={
              <span className="inline-flex items-center gap-1.5">
                {workingNow > 0 && <StatusDot state="working" pulse />}
                {workingNow}
              </span>
            }
          />
          <Stat label="Tokens" value={fmtTokens(totalTokens)} />
        </div>
        <Stat label="Cost" value={fmtCost(totalTokens)} />
        <StreamBadge state={streamState} />
      </div>
    </header>
  );
}

function Stat({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div className="flex flex-col items-end leading-tight">
      <span className="text-[10px] uppercase tracking-wider text-ink-dimmer">{label}</span>
      <span className="text-sm text-ink font-semibold tabular-nums">{value}</span>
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
    <div className="flex items-center gap-2 px-2.5 py-1.5 rounded-md border border-bg-border bg-bg-panel2">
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
    <aside className="flex flex-col min-h-0 bg-bg-panel/40">
      <div className="px-4 pt-4 pb-2 flex items-center gap-2">
        <Users className="w-3.5 h-3.5 text-ink-dim" />
        <span className="text-[11px] uppercase tracking-wider text-ink-dim font-semibold">
          Agents ({active.length})
        </span>
      </div>
      <div className="flex-1 overflow-auto px-2 pb-3 space-y-0.5">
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
        "w-full text-left px-3 py-2 rounded-md border transition-colors group",
        selected
          ? "border-brand/50 bg-brand/10"
          : "border-transparent hover:border-bg-border hover:bg-bg-panel"
      )}
    >
      <div className="flex items-center gap-2">
        <StatusDot state={state as any} pulse={state === "working"} />
        <span className="text-sm font-medium text-ink truncate">{agent.name}</span>
      </div>
      <div className="mt-1 flex items-center justify-between text-[11px] text-ink-dimmer">
        <span className="truncate">{shortPersona(agent.role_summary)}</span>
        <span className="tabular-nums pl-2 shrink-0">
          {agent.tasks ? `${agent.tasks} • ${fmtTokens(agent.tokens)}` : "—"}
        </span>
      </div>
    </button>
  );
}

function shortPersona(s?: string | null) {
  if (!s) return "—";
  const dash = s.indexOf("—");
  return dash > 0 ? s.slice(dash + 1).trim() : s;
}

// ───────────────────────────────────────────────────────────────────────────────
// Feed
// ───────────────────────────────────────────────────────────────────────────────
function FeedView({
  feed,
  paused,
  onPauseToggle,
  onOpenTask,
  onOpenAgent,
}: {
  feed: FeedItem[];
  paused: boolean;
  onPauseToggle: () => void;
  onOpenTask: (id: string) => void;
  onOpenAgent: (name: string) => void;
}) {
  const items = useMemo(() => [...feed].reverse(), [feed]); // newest first
  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between">
        <h2 className="text-sm font-semibold flex items-center gap-2">
          <Activity className="w-4 h-4 text-brand" />
          Internal team conversation
        </h2>
        <button
          type="button"
          onClick={onPauseToggle}
          className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-[11px] rounded-md border border-bg-border bg-bg-panel hover:bg-bg-panel2 text-ink-dim"
        >
          {paused ? <Play className="w-3 h-3" /> : <Pause className="w-3 h-3" />}
          {paused ? "Resume" : "Pause"}
        </button>
      </div>
      {items.length === 0 ? (
        <Empty
          title="No events yet"
          hint="Start a Claude Code session in /Users/alpesh/Desktop/tution and ask the Planner for something."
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
  return (
    <li className="fade-up grid grid-cols-[88px_minmax(0,1fr)] gap-3 px-3 py-2.5 rounded-lg border border-bg-border bg-bg-panel hover:bg-bg-panel2 transition-colors">
      <div className="flex flex-col text-[11px] text-ink-dimmer">
        <span className="tabular-nums">{fmtTsTime(ev.ts)}</span>
        <span className="text-ink-dimmer/80">{fmtRelative(ev.ts)}</span>
      </div>
      <div className="min-w-0">
        <div className="flex flex-wrap items-center gap-2 text-xs mb-0.5">
          <Pill tone={meta.tone}>{meta.label}</Pill>
          {meta.from && (
            <>
              <button
                type="button"
                onClick={() => meta.from && onOpenAgent(meta.from)}
                className="text-ink font-medium hover:text-brand-hi"
              >
                {meta.from}
              </button>
              <ArrowRight className="w-3 h-3 text-ink-dimmer" />
            </>
          )}
          {meta.to && (
            <button
              type="button"
              onClick={() => meta.to && onOpenAgent(meta.to)}
              className="text-ink font-medium hover:text-brand-hi"
            >
              {meta.to}
            </button>
          )}
          {ev.tokens ? (
            <span className="text-[11px] text-ink-dimmer">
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
            className="mt-2 inline-flex items-center gap-1 text-[11px] text-brand hover:text-brand-hi"
          >
            View full task
            <ExternalLink className="w-3 h-3" />
          </button>
        )}
      </div>
    </li>
  );
}

function describeEvent(ev: FeedItem): {
  label: string;
  tone: "neutral" | "ok" | "warn" | "bad" | "brand";
  from?: string;
  to?: string;
  body: string;
} {
  switch (ev.kind) {
    case "user_prompt":
      return {
        label: "CEO → Planner",
        tone: "brand",
        body: ev.text || "(empty prompt)",
      };
    case "spawn":
      return {
        label: "Planner → " + (ev.agent || "?"),
        tone: "brand",
        from: "Planner",
        to: ev.agent || undefined,
        body: ev.brief || "(brief omitted)",
      };
    case "report":
      return {
        label: (ev.agent || "?") + " → Planner",
        tone: ev.report && /FAIL|BUG|FOUND|issues|critical/i.test(ev.report) ? "warn" : "ok",
        from: ev.agent || undefined,
        to: "Planner",
        body: ev.report || "(no report)",
      };
    case "hire":
      return {
        label: "HIRED",
        tone: "ok",
        body: `Hired ${ev.agent}. File: ${ev.text || "—"}`,
      };
    case "fire":
      return {
        label: "ARCHIVED",
        tone: "warn",
        body: `Archived ${ev.agent}. File: ${ev.text || "—"}`,
      };
    case "tool_use":
      return {
        label: ev.tool || "tool",
        tone: "neutral",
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
      <tbody>
        {rows.map((t) => (
          <tr
            key={t.id}
            onClick={() => onOpenTask(t.id)}
            className={classNames(
              "border-t border-bg-border cursor-pointer hover:bg-bg-panel2 transition-colors",
              highlightInProgress && t.status === "in_progress" && "bg-brand/5"
            )}
          >
            <td className="py-2 pr-2 text-ink-dim whitespace-nowrap text-xs tabular-nums">
              {fmtTs(t.started_at)}
            </td>
            <td className="py-2 pr-2 text-ink whitespace-nowrap font-medium text-xs">
              {t.agent}
            </td>
            <td className="py-2 pr-2 text-ink-dim max-w-[440px]">
              <span className="line-clamp-2 leading-snug">{truncate(t.brief, 200)}</span>
            </td>
            <td className="py-2 pr-2 text-right tabular-nums text-ink-dim text-xs">
              {fmtTokens(t.tokens)}
            </td>
            <td className="py-2 pr-2 text-right tabular-nums text-ink-dim text-xs">
              {fmtDur(t.duration_ms)}
            </td>
            <td className="py-2 text-right">
              <TaskStatusPill task={t} />
            </td>
          </tr>
        ))}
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
      accessory={<span className="text-[11px] text-ink-dimmer">{tasks.length} rows</span>}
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
  const maxByDay = Math.max(1, ...data.cost.by_day.map((d) => d.tokens));
  const days = [...data.cost.by_day].reverse();
  return (
    <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
      <Card title="Totals" className="lg:col-span-1">
        <div className="space-y-3">
          <KV k="Tokens" v={fmtTokens(data.cost.total_tokens)} />
          <KV k="Est. cost" v={fmtCost(data.cost.total_tokens)} />
          <KV k="Agents used" v={data.cost.by_agent.length} />
          <KV k="Days" v={data.cost.by_day.length} />
          <p className="text-[10px] text-ink-dimmer pt-2">
            Cost = tokens × blended sonnet rate. Override
            <code className="text-ink"> WORKFORCE_COST_PER_MTOK</code> for exact pricing.
          </p>
        </div>
      </Card>
      <Card
        title="By agent"
        className="lg:col-span-2"
        accessory={<span className="text-[11px] text-ink-dimmer">spend ranked</span>}
      >
        {data.cost.by_agent.length === 0 ? (
          <Empty title="No spend recorded yet" />
        ) : (
          <table className="w-full text-sm">
            <thead>
              <tr className="text-[10px] uppercase tracking-wider text-ink-dimmer">
                <th className="text-left font-medium pb-2">Agent</th>
                <th className="text-right font-medium pb-2">Tasks</th>
                <th className="text-right font-medium pb-2">Tokens</th>
                <th className="text-right font-medium pb-2">Cost</th>
                <th className="text-right font-medium pb-2">Runtime</th>
                <th className="text-left font-medium pb-2 pl-3 w-1/4">Share</th>
              </tr>
            </thead>
            <tbody>
              {data.cost.by_agent.map((b) => {
                const share =
                  data.cost.total_tokens > 0
                    ? Math.round((b.tokens / data.cost.total_tokens) * 100)
                    : 0;
                return (
                  <tr key={b.agent} className="border-t border-bg-border">
                    <td className="py-2 text-ink font-medium">{b.agent}</td>
                    <td className="py-2 text-right text-ink-dim tabular-nums">{b.n}</td>
                    <td className="py-2 text-right text-ink-dim tabular-nums">
                      {fmtTokens(b.tokens)}
                    </td>
                    <td className="py-2 text-right text-ink tabular-nums">
                      {fmtCost(b.tokens)}
                    </td>
                    <td className="py-2 text-right text-ink-dim tabular-nums">
                      {fmtDur(b.duration_ms)}
                    </td>
                    <td className="py-2 pl-3">
                      <div className="h-1.5 rounded bg-bg-panel2 overflow-hidden">
                        <div
                          className="h-full bg-brand"
                          style={{ width: `${share}%` }}
                        />
                      </div>
                      <span className="text-[10px] text-ink-dimmer">{share}%</span>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </Card>
      <Card title="By day (last 30)" className="lg:col-span-3">
        {days.length === 0 ? (
          <Empty title="No activity in the last 30 days" />
        ) : (
          <div className="flex items-end gap-2 overflow-x-auto pb-2">
            {days.map((d) => (
              <div key={d.day} className="flex flex-col items-center gap-1 min-w-[44px]">
                <div className="h-24 w-full flex items-end">
                  <div
                    className="w-full bg-brand/70 rounded-sm"
                    style={{
                      height: `${Math.max(2, (d.tokens / maxByDay) * 100)}%`,
                    }}
                    title={`${fmtTokens(d.tokens)} (${d.n} tasks)`}
                  />
                </div>
                <span className="text-[10px] text-ink-dimmer tabular-nums">
                  {d.day.slice(5)}
                </span>
                <span className="text-[10px] text-ink-dim tabular-nums">
                  {fmtTokens(d.tokens)}
                </span>
              </div>
            ))}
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
    <Card title="Sessions" accessory={<span className="text-[11px] text-ink-dimmer">{sessions.length}</span>}>
      {sessions.length === 0 ? (
        <Empty title="No sessions yet" />
      ) : (
        <table className="w-full text-sm">
          <thead>
            <tr className="text-[10px] uppercase tracking-wider text-ink-dimmer">
              <th className="text-left font-medium pb-2">Started</th>
              <th className="text-left font-medium pb-2">Session ID</th>
              <th className="text-right font-medium pb-2">Tasks</th>
              <th className="text-right font-medium pb-2">Tokens</th>
              <th className="text-right font-medium pb-2">Status</th>
            </tr>
          </thead>
          <tbody>
            {sessions.map((s) => (
              <tr key={s.id} className="border-t border-bg-border">
                <td className="py-2 text-ink-dim tabular-nums text-xs whitespace-nowrap">
                  {fmtTs(s.started_at)}
                </td>
                <td className="py-2 text-ink font-mono text-xs">{s.id.slice(0, 24)}</td>
                <td className="py-2 text-right text-ink-dim tabular-nums">{s.task_count}</td>
                <td className="py-2 text-right text-ink-dim tabular-nums">
                  {fmtTokens(s.total_tokens)}
                </td>
                <td className="py-2 text-right">
                  {s.ended_at ? <Pill tone="neutral">ended</Pill> : <Pill tone="ok">open</Pill>}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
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
        <input
          autoFocus
          type="search"
          placeholder="Search briefs and reports (e.g. razorpay, health, login)…"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          className="w-full bg-bg-panel2 border border-bg-border rounded-lg px-3 py-2 text-sm text-ink placeholder:text-ink-dimmer focus:outline-none focus:border-brand"
        />
        {loading && <p className="text-xs text-ink-dimmer">Searching…</p>}
        {!loading && touched && results.length === 0 && (
          <Empty title={`No matches for "${q}"`} />
        )}
        <ul className="space-y-2">
          {results.map((r) => (
            <li
              key={r.id}
              className="px-3 py-2.5 rounded-lg border border-bg-border bg-bg-panel"
            >
              <div className="flex items-center gap-2 text-[11px] text-ink-dimmer mb-1">
                <span className="tabular-nums">{fmtTs(r.ts)}</span>
                <Pill tone="neutral">{r.kind}</Pill>
                {r.agent && <span className="text-ink-dim">{r.agent}</span>}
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
        aria-label="Close"
        className="flex-1 bg-black/50 backdrop-blur-sm"
      />
      <aside className="w-full sm:w-[560px] max-w-full bg-bg-panel border-l border-bg-border flex flex-col pt-safe pb-safe">
        <header className="px-5 py-3 border-b border-bg-border flex items-center justify-between">
          <h3 className="text-sm font-semibold flex items-center gap-2">{title}</h3>
          <button
            type="button"
            onClick={onClose}
            className="p-1 rounded text-ink-dim hover:text-ink hover:bg-bg-panel2"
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
  return (
    <SidePanel
      title={
        <span className="inline-flex items-center gap-2">
          <StatusDot
            state={agent.status === "archived" ? "archived" : agent.in_progress > 0 ? "working" : "active"}
            pulse={agent.in_progress > 0}
          />
          {agent.name}
        </span>
      }
      onClose={onClose}
    >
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
                className="px-3 py-2 rounded-lg border border-bg-border bg-bg-panel cursor-pointer hover:bg-bg-panel2"
              >
                <div className="flex items-center justify-between text-[11px] text-ink-dimmer mb-1">
                  <span>{fmtTs(t.started_at)}</span>
                  <TaskStatusPill task={t} />
                </div>
                <p className="text-sm text-ink-dim line-clamp-2">
                  {truncate(t.brief, 200)}
                </p>
                <div className="mt-1 flex items-center gap-3 text-[11px] text-ink-dimmer">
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
          <code className="text-[11px] text-ink-dim">{taskId.slice(0, 10)}</code>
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
              <KV k="Agent" v={state.task.agent} />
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
                    <span className="tabular-nums text-ink-dimmer">{fmtTs(e.ts)}</span>{" "}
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

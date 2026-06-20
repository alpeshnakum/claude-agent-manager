"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import {
  Search,
  Users,
  X,
  ChevronDown,
  Sparkles,
  CircleDollarSign,
  Activity,
  ArrowDown,
  Settings2,
  Eye,
  EyeOff,
  AlertTriangle,
  FolderTree,
  Check,
} from "lucide-react";
import type { DashboardData, FeedItem, AgentSummary, TaskListItem } from "@/lib/queries";
import { fmtDur, fmtTokens, fmtCost, fmtRelative, fmtTs, truncate, classNames } from "@/lib/format";
import { getPersona, PLANNER, CEO } from "@/lib/personas";
import { Avatar, StatusDot, Pill } from "@/components/ui";

type Bubble = {
  ev: FeedItem;
  speaker: "you" | "planner" | "worker" | "system";
  workerSlug?: string;
  body: string;
  tone: "neutral" | "ok" | "warn" | "bad" | "brand";
  hasIssues?: boolean;
};

export default function SimpleChat({ initial }: { initial: DashboardData }) {
  const [data, setData] = useState<DashboardData>(initial);
  const [feed, setFeed] = useState<FeedItem[]>(initial.feed);
  const [streamState, setStreamState] = useState<"connecting" | "live" | "down">("connecting");
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [expanded, setExpanded] = useState<Set<number>>(new Set());
  const [autoScroll, setAutoScroll] = useState(true);
  const [showSystem, setShowSystem] = useState(true);
  const lastIdRef = useRef<number>(initial.latest_event_id);
  const bottomRef = useRef<HTMLDivElement>(null);
  const autoScrollRef = useRef(true);
  const prevLenRef = useRef(0);

  const projectQS = useMemo(
    () => (data.project?.root ? `&project=${encodeURIComponent(data.project.root)}` : ""),
    [data.project?.root]
  );

  // SSE for new events
  useEffect(() => {
    const es = new EventSource(`/api/stream?since=${lastIdRef.current}${projectQS}`);
    es.addEventListener("hello", () => setStreamState("live"));
    es.addEventListener("feed", (ev: MessageEvent) => {
      try {
        const row: FeedItem = JSON.parse(ev.data);
        setFeed((cur) => {
          if (cur.some((c) => c.id === row.id)) return cur;
          const next = [...cur, row].sort((a, b) => a.id - b.id);
          if (next.length > 500) next.splice(0, next.length - 500);
          lastIdRef.current = Math.max(lastIdRef.current, row.id);
          return next;
        });
      } catch {}
    });
    es.addEventListener("error", () => setStreamState("down"));
    es.onerror = () => setStreamState("down");
    return () => es.close();
  }, [projectQS]);

  // Periodic refresh of summary data
  useEffect(() => {
    let alive = true;
    const tick = async () => {
      try {
        const qs = projectQS.replace(/^&/, "?");
        const r = await fetch(`/api/dashboard${qs}`, { cache: "no-store" });
        if (!r.ok) return;
        const next: DashboardData = await r.json();
        if (!alive) return;
        setData((prev) => ({ ...prev, ...next, feed: prev.feed }));
      } catch {}
    };
    const h = setInterval(tick, 10000);
    return () => {
      alive = false;
      clearInterval(h);
    };
  }, [projectQS]);

  // Auto-scroll to bottom only when the feed grows AND user is near bottom.
  useEffect(() => {
    const grew = feed.length > prevLenRef.current;
    prevLenRef.current = feed.length;
    if (!grew || !autoScrollRef.current) return;
    bottomRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [feed]);

  // Detect manual scroll-away on the WINDOW → disable auto-scroll
  useEffect(() => {
    const onScroll = () => {
      const doc = document.documentElement;
      const distance = doc.scrollHeight - (window.scrollY + window.innerHeight);
      const near = distance < 120;
      autoScrollRef.current = near;
      setAutoScroll((cur) => (cur === near ? cur : near));
    };
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  // Cmd-K / Ctrl-K → open search
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setSearchOpen((v) => !v);
      } else if (e.key === "Escape") {
        setSearchOpen(false);
        setDrawerOpen(false);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const bubbles = useMemo(() => buildBubbles(feed, showSystem), [feed, showSystem]);
  const summary = useMemo(() => summarize(data, feed), [data, feed]);

  return (
    <main className="min-h-screen flex flex-col">
      <Header
        data={data}
        streamState={streamState}
        summary={summary}
        onOpenSearch={() => setSearchOpen(true)}
        onOpenAgents={() => setDrawerOpen(true)}
        showSystem={showSystem}
        onToggleSystem={() => setShowSystem((v) => !v)}
      />

      <BudgetBanner budget={data.budget} />

      <div className="flex-1 max-w-3xl w-full mx-auto px-3 sm:px-5 py-6 sm:py-10 pb-28 sm:pb-32">
        <Welcome />
        {bubbles.length === 0 ? (
          <EmptyState root={data.project?.root} />
        ) : (
          <Timeline bubbles={bubbles} expanded={expanded} setExpanded={setExpanded} />
        )}
        <div ref={bottomRef} />
      </div>

      {!autoScroll && (
        <button
          type="button"
          onClick={() => {
            autoScrollRef.current = true;
            setAutoScroll(true);
            bottomRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
          }}
          className="fixed bottom-24 sm:bottom-28 left-1/2 -translate-x-1/2 z-10 inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full glass-strong text-brand-hi text-xs font-semibold shadow-glow ring-1 ring-brand/40 hover:text-brand cursor-pointer transition-colors"
        >
          <ArrowDown className="w-3.5 h-3.5" />
          Jump to latest
        </button>
      )}

      <FooterStrip data={data} summary={summary} streamState={streamState} />

      {drawerOpen && (
        <AgentDrawer
          agents={data.agents}
          tasks={data.tasks}
          onClose={() => setDrawerOpen(false)}
        />
      )}
      {searchOpen && (
        <SearchPalette onClose={() => setSearchOpen(false)} projectQS={projectQS} />
      )}
    </main>
  );
}

// ───────────────────────────────────────────────────────────────────────────────
// Budget banner
// ───────────────────────────────────────────────────────────────────────────────
function BudgetBanner({ budget }: { budget: DashboardData["budget"] }) {
  if (!budget || budget.daily_limit <= 0) return null;
  if (budget.used_pct < 0.8) return null;
  const over = budget.used_pct >= 1;
  return (
    <div className="max-w-3xl w-full mx-auto px-3 sm:px-5 mt-3">
      <div
        className={classNames(
          "glass rounded-2xl text-[12px] px-3.5 py-2.5 flex items-center gap-2 shadow-glass ring-1",
          over ? "ring-bad/40 text-bad" : "ring-warn/40 text-warn"
        )}
      >
        <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
        <span className="truncate">
          {over ? "Over" : "Approaching"} daily budget —{" "}
          <span className="font-mono">{fmtCost(budget.today_tokens)}</span>
          {" / "}
          <span className="font-mono">${budget.daily_limit.toFixed(2)}</span>{" "}
          <span className="font-mono">({Math.round(budget.used_pct * 100)}%)</span>
        </span>
      </div>
    </div>
  );
}

// ───────────────────────────────────────────────────────────────────────────────
// Header
// ───────────────────────────────────────────────────────────────────────────────
function Header({
  data,
  streamState,
  summary,
  onOpenSearch,
  onOpenAgents,
  showSystem,
  onToggleSystem,
}: {
  data: DashboardData;
  streamState: "connecting" | "live" | "down";
  summary: ReturnType<typeof summarize>;
  onOpenSearch: () => void;
  onOpenAgents: () => void;
  showSystem: boolean;
  onToggleSystem: () => void;
}) {
  return (
    <header className="sticky top-0 z-20 pt-safe px-3 sm:px-5 pt-3">
      <div className="max-w-3xl mx-auto glass-strong rounded-3xl shadow-glass px-3 sm:px-5 py-3 sm:py-3.5 flex items-center gap-2 sm:gap-4">
        <div className="flex items-center gap-2 sm:gap-2.5 min-w-0 flex-1">
          <div
            className="w-9 h-9 shrink-0 rounded-2xl flex items-center justify-center shadow-glow"
            style={{
              background:
                "conic-gradient(from 220deg at 50% 50%, #7c8cff, #a371f7, #db61a2, #7c8cff)",
            }}
          >
            <Sparkles className="w-4 h-4 text-white" />
          </div>
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-2 min-w-0">
              <h1 className="text-sm font-semibold tracking-tight">Workforce</h1>
              <StatusChip state={streamState} text={summary.status} />
            </div>
            <p className="text-[11px] text-ink-dimmer truncate">{summary.subtitle}</p>
          </div>
        </div>

        <div className="flex items-center gap-1 sm:gap-1.5 shrink-0">
          {data.projects && data.projects.length > 1 && (
            <ProjectSwitcher projects={data.projects} />
          )}
          <HeaderBtn
            icon={<Search className="w-4 h-4" />}
            label="Search"
            srOnly
            hint="⌘K"
            onClick={onOpenSearch}
          />
          <HeaderBtn
            icon={<Users className="w-4 h-4" />}
            label={`${data.agents.length}`}
            inlineLabel
            onClick={onOpenAgents}
          />
          <HeaderBtn
            icon={showSystem ? <Eye className="w-4 h-4" /> : <EyeOff className="w-4 h-4" />}
            label={showSystem ? "System on" : "System off"}
            srOnly
            onClick={onToggleSystem}
            quiet
          />
          <a
            href={`/advanced${typeof window !== "undefined" ? window.location.search : ""}`}
            className="hidden md:inline-flex items-center gap-1 px-2 py-1.5 text-[11px] text-ink-dimmer hover:text-ink-dim cursor-pointer transition-colors"
            title="Open the dense monitoring dashboard"
          >
            <Settings2 className="w-3 h-3" /> advanced
          </a>
        </div>
      </div>
    </header>
  );
}

function HeaderBtn({
  icon,
  label,
  onClick,
  hint,
  quiet,
  srOnly,
  inlineLabel,
}: {
  icon: React.ReactNode;
  label: string;
  onClick: () => void;
  hint?: string;
  quiet?: boolean;
  srOnly?: boolean;     // on phone show icon only, label is screen-reader only
  inlineLabel?: boolean; // always show label inline (e.g. agent count)
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={label}
      className={classNames(
        "inline-flex items-center justify-center gap-1.5 h-9 min-w-[36px] px-2 sm:px-2.5 rounded-full text-[12px] font-medium cursor-pointer transition-colors",
        quiet
          ? "text-ink-dimmer hover:text-ink hover:bg-white/5"
          : "glass-soft text-ink-dim hover:text-ink hover:bg-white/10"
      )}
    >
      {icon}
      {inlineLabel && <span className="tabular-nums font-mono">{label}</span>}
      {!inlineLabel && !srOnly && <span className="hidden sm:inline">{label}</span>}
      {srOnly && <span className="sr-only">{label}</span>}
      {hint && (
        <span className="hidden sm:inline text-[10px] text-ink-dimmer bg-white/5 rounded px-1 py-px font-mono">
          {hint}
        </span>
      )}
    </button>
  );
}

function ProjectSwitcher({
  projects,
}: {
  projects: DashboardData["projects"];
}) {
  const [open, setOpen] = useState(false);
  const active = projects.find((p) => p.active) || projects[0];
  return (
    <div className="relative">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="inline-flex items-center gap-1.5 h-9 px-2 sm:px-2.5 rounded-full glass-soft text-ink-dim hover:text-ink hover:bg-white/10 text-[12px] font-medium cursor-pointer transition-colors"
        aria-label="Switch project"
      >
        <FolderTree className="w-4 h-4" />
        <span className="hidden sm:inline max-w-[120px] truncate">{active?.label}</span>
        <ChevronDown className="w-3 h-3 opacity-60" />
      </button>
      {open && (
        <>
          <button
            type="button"
            aria-label="Close"
            onClick={() => setOpen(false)}
            className="fixed inset-0 z-30"
          />
          <ul
            className="absolute right-0 mt-2 z-40 min-w-[220px] rounded-2xl glass-strong shadow-glass overflow-hidden p-1"
          >
            {projects.map((p) => (
              <li key={p.root}>
                <a
                  href={`?project=${encodeURIComponent(p.root)}`}
                  className={classNames(
                    "flex items-center gap-2 px-3 py-2 rounded-xl text-[12px] cursor-pointer transition-colors hover:bg-white/5",
                    p.active ? "text-ink" : "text-ink-dim"
                  )}
                >
                  {p.active ? (
                    <Check className="w-3.5 h-3.5 text-brand shrink-0" />
                  ) : (
                    <span className="w-3.5 h-3.5 shrink-0" />
                  )}
                  <span className="flex-1 truncate">{p.label}</span>
                  <code className="text-[10px] text-ink-dimmer truncate max-w-[120px] font-mono">
                    {p.root}
                  </code>
                </a>
              </li>
            ))}
          </ul>
        </>
      )}
    </div>
  );
}

function StatusChip({
  state,
  text,
}: {
  state: "connecting" | "live" | "down";
  text: string;
}) {
  const cfg = {
    live: { dot: "ok" as const, label: text },
    connecting: { dot: "warn" as const, label: "connecting…" },
    down: { dot: "bad" as const, label: "offline" },
  }[state];
  return (
    <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full bg-white/5 ring-1 ring-white/10 text-[10px] font-medium tracking-wide text-ink-dim">
      <StatusDot state={cfg.dot} size={6} pulse />
      {cfg.label}
    </span>
  );
}

// ───────────────────────────────────────────────────────────────────────────────
// Welcome (one-time helper at top of conversation)
// ───────────────────────────────────────────────────────────────────────────────
function Welcome() {
  return (
    <div className="text-center mb-8 sm:mb-10 px-2">
      <div
        className="inline-flex w-14 h-14 sm:w-16 sm:h-16 rounded-3xl items-center justify-center shadow-glow"
        style={{
          background:
            "linear-gradient(160deg, rgba(124,140,255,0.22), rgba(163,113,247,0.18))",
          border: "1px solid rgba(124,140,255,0.4)",
        }}
      >
        <Sparkles className="w-6 h-6 sm:w-7 sm:h-7 text-brand-hi" />
      </div>
      <h2 className="mt-3 sm:mt-4 text-lg sm:text-xl font-semibold tracking-tight">
        Your team's conversation
      </h2>
      <p className="mt-1 text-[13px] sm:text-sm text-ink-dim max-w-md mx-auto leading-relaxed">
        Every message your AI workforce sends — CEO to Planner, Planner to specialists,
        specialists back. Top to bottom, like a chat.
      </p>
    </div>
  );
}

function EmptyState({ root }: { root?: string }) {
  return (
    <div className="glass rounded-3xl shadow-glass text-center py-14 px-6 max-w-lg mx-auto">
      <p className="text-sm text-ink-dim leading-relaxed">
        Nothing yet. Open Claude from{" "}
        <code className="font-mono text-ink-dim bg-white/5 rounded px-1.5 py-0.5">
          {root || "your project"}
        </code>{" "}
        and ask the Planner for something — it shows up here as it happens.
      </p>
    </div>
  );
}

// ───────────────────────────────────────────────────────────────────────────────
// Timeline + bubbles
// ───────────────────────────────────────────────────────────────────────────────
function Timeline({
  bubbles,
  expanded,
  setExpanded,
}: {
  bubbles: Bubble[];
  expanded: Set<number>;
  setExpanded: (s: Set<number>) => void;
}) {
  // group by day for separators
  const groups = useMemo(() => {
    const g: { day: string; items: Bubble[] }[] = [];
    let cur: { day: string; items: Bubble[] } | null = null;
    for (const b of bubbles) {
      const day = b.ev.ts.slice(0, 10);
      if (!cur || cur.day !== day) {
        cur = { day, items: [] };
        g.push(cur);
      }
      cur.items.push(b);
    }
    return g;
  }, [bubbles]);

  const toggle = (id: number) => {
    const next = new Set(expanded);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    setExpanded(next);
  };

  return (
    <div className="space-y-1">
      {groups.map((g) => (
        <div key={g.day} className="space-y-2">
          <DaySeparator day={g.day} />
          {g.items.map((b, i) => {
            if (b.speaker === "system") return <SystemNote key={b.ev.id} bubble={b} />;
            const prev = g.items[i - 1];
            const sameSpeakerAsPrev =
              prev &&
              prev.speaker === b.speaker &&
              (b.speaker !== "worker" || prev.workerSlug === b.workerSlug);
            return (
              <ChatBubble
                key={b.ev.id}
                bubble={b}
                expanded={expanded.has(b.ev.id)}
                onToggle={() => toggle(b.ev.id)}
                stacked={!!sameSpeakerAsPrev}
              />
            );
          })}
        </div>
      ))}
    </div>
  );
}

function DaySeparator({ day }: { day: string }) {
  const label = useMemo(() => {
    const d = new Date(day);
    const today = new Date(); today.setHours(0, 0, 0, 0);
    const dt = new Date(d); dt.setHours(0, 0, 0, 0);
    const diff = (today.getTime() - dt.getTime()) / 86_400_000;
    if (diff === 0) return "Today";
    if (diff === 1) return "Yesterday";
    return d.toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" });
  }, [day]);
  return (
    <div className="flex items-center gap-3 my-6">
      <span className="flex-1 h-px bg-gradient-to-r from-transparent via-white/15 to-white/10" />
      <span className="glass-soft rounded-full px-3 py-1 text-[10px] uppercase tracking-wider text-ink-dimmer">
        {label}
      </span>
      <span className="flex-1 h-px bg-gradient-to-l from-transparent via-white/15 to-white/10" />
    </div>
  );
}

function ChatBubble({
  bubble,
  expanded,
  onToggle,
  stacked,
}: {
  bubble: Bubble;
  expanded: boolean;
  onToggle: () => void;
  stacked: boolean;
}) {
  const isYou = bubble.speaker === "you";
  const persona =
    bubble.speaker === "you" ? CEO :
    bubble.speaker === "planner" ? PLANNER :
    getPersona(bubble.workerSlug);

  const tone = bubble.tone;
  const body = bubble.body || "(no content)";
  const long = body.length > 280 || body.includes("\n");

  return (
    <div className={classNames("fade-up flex items-end gap-2 sm:gap-2.5", isYou && "flex-row-reverse")}>
      {stacked ? (
        <span className="w-8 h-8 shrink-0" aria-hidden />
      ) : (
        <Avatar persona={persona} size={32} />
      )}
      <div className={classNames("flex flex-col min-w-0 max-w-[88%] sm:max-w-[78%]", isYou && "items-end")}>
        {!stacked && (
          <div
            className={classNames(
              "flex items-baseline gap-2 mb-1 px-1",
              isYou && "flex-row-reverse"
            )}
          >
            <span className="text-[12px] font-semibold text-ink">
              {persona.name}
              {bubble.speaker === "worker" && (
                <span className="text-ink-dimmer font-normal ml-1.5">· {persona.role}</span>
              )}
            </span>
            <span className="text-[11px] text-ink-dimmer font-mono" title={fmtTs(bubble.ev.ts)}>
              {fmtRelative(bubble.ev.ts)}
            </span>
          </div>
        )}
        <button
          type="button"
          onClick={long || bubble.ev.task_id ? onToggle : undefined}
          className={classNames(
            "text-left px-4 py-3 rounded-3xl text-sm leading-relaxed transition-colors group",
            bubbleClasses(tone, isYou),
            (long || bubble.ev.task_id) && "cursor-pointer"
          )}
        >
          {bubble.speaker === "worker" && bubble.hasIssues && (
            <span className="mb-1.5 inline-flex">
              <Pill tone="warn">issues found</Pill>
            </span>
          )}
          <div
            className={classNames(
              "whitespace-pre-wrap break-words",
              !expanded && "line-clamp-4"
            )}
          >
            {body}
          </div>
          {(long || bubble.ev.tokens || bubble.ev.duration_ms) && (
            <div
              className={classNames(
                "mt-2 flex items-center gap-3 text-[11px] font-mono",
                isYou ? "justify-end text-bg/70" : "text-ink-dimmer"
              )}
            >
              {bubble.ev.tokens ? <span>{fmtTokens(bubble.ev.tokens)} tok</span> : null}
              {bubble.ev.duration_ms ? <span>{fmtDur(bubble.ev.duration_ms)}</span> : null}
              {bubble.ev.tokens ? <span>{fmtCost(bubble.ev.tokens)}</span> : null}
              {long && (
                <span
                  className={classNames(
                    "ml-auto inline-flex items-center gap-1 font-sans",
                    isYou ? "text-bg/80" : "text-brand-hi"
                  )}
                >
                  {expanded ? "show less" : "show more"}
                  <ChevronDown
                    className={classNames(
                      "w-3 h-3 transition-transform",
                      expanded && "rotate-180"
                    )}
                  />
                </span>
              )}
            </div>
          )}
        </button>
      </div>
    </div>
  );
}

function bubbleClasses(tone: Bubble["tone"], isYou: boolean) {
  if (isYou) {
    return "bg-brand text-bg ring-1 ring-brand-hi/50 shadow-glow hover:bg-brand-hi";
  }
  switch (tone) {
    case "ok":
      return "glass ring-1 ring-ok/30 shadow-glass hover:bg-white/[0.07]";
    case "warn":
      return "glass ring-1 ring-warn/40 shadow-glass hover:bg-white/[0.07]";
    case "bad":
      return "glass ring-1 ring-bad/40 shadow-glass hover:bg-white/[0.07]";
    case "brand":
      return "glass ring-1 ring-brand/25 shadow-glass hover:bg-white/[0.07]";
    default:
      return "glass shadow-glass hover:bg-white/[0.07]";
  }
}

function SystemNote({ bubble }: { bubble: Bubble }) {
  return (
    <div className="fade-up my-2 text-center">
      <span className="inline-flex items-center gap-1.5 text-[11px] text-ink-dimmer px-3 py-1 rounded-full glass-soft">
        {bubble.body}
      </span>
    </div>
  );
}

// ───────────────────────────────────────────────────────────────────────────────
// Footer strip (live + cost glance)
// ───────────────────────────────────────────────────────────────────────────────
function FooterStrip({
  data,
  summary,
  streamState,
}: {
  data: DashboardData;
  summary: ReturnType<typeof summarize>;
  streamState: "connecting" | "live" | "down";
}) {
  return (
    <footer className="sticky bottom-0 z-10 px-3 sm:px-5 pb-2 pb-safe">
      <div className="max-w-3xl mx-auto glass-soft rounded-2xl px-4 py-2.5 sm:py-3 flex items-center gap-3 sm:gap-4">
        <div className="flex items-center gap-2 text-[12px] text-ink-dim min-w-0">
          <Activity className="w-3.5 h-3.5 text-brand shrink-0" />
          <span className="truncate">{summary.statusLong}</span>
        </div>
        <div className="ml-auto flex items-center gap-2 sm:gap-4 text-[11px] text-ink-dimmer shrink-0">
          <span className="inline-flex items-center gap-1.5">
            <CircleDollarSign className="w-3 h-3" />
            <span className="tabular-nums font-mono">{fmtCost(data.cost.total_tokens)}</span>
          </span>
          <span className="hidden sm:inline font-mono">{data.agents.filter((a) => a.status === "active").length} active</span>
          <span className="hidden sm:inline">{streamState === "live" ? "live" : streamState}</span>
        </div>
      </div>
    </footer>
  );
}

// ───────────────────────────────────────────────────────────────────────────────
// Agent drawer
// ───────────────────────────────────────────────────────────────────────────────
function AgentDrawer({
  agents,
  tasks,
  onClose,
}: {
  agents: AgentSummary[];
  tasks: TaskListItem[];
  onClose: () => void;
}) {
  return (
    <div className="fixed inset-0 z-30 flex">
      <button type="button" aria-label="Close" onClick={onClose} className="flex-1 bg-black/55 backdrop-blur-sm" />
      <aside className="w-full sm:w-[420px] max-w-full glass-strong border-l border-white/10 flex flex-col pt-safe pb-safe">
        <header className="px-4 sm:px-5 py-3 sm:py-4 border-b border-white/8 flex items-center justify-between">
          <h3 className="text-sm font-semibold flex items-center gap-2">
            <Users className="w-4 h-4 text-brand" /> Your team
          </h3>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="w-9 h-9 inline-flex items-center justify-center rounded-full text-ink-dim hover:text-ink hover:bg-white/10 cursor-pointer transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </header>
        <div className="flex-1 overflow-auto p-3 sm:p-4 space-y-2">
          {agents.map((a) => {
            const p = getPersona(a.name);
            const lastTask = tasks.find((t) => t.agent === a.name);
            const state =
              a.status === "archived" ? "archived" : a.in_progress > 0 ? "working" : a.tasks > 0 ? "active" : "idle";
            return (
              <div
                key={a.name}
                className="glass rounded-2xl shadow-glass p-4"
              >
                <div className="flex items-start gap-3">
                  <Avatar persona={p} size={40} />
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2">
                      <span className="text-sm font-semibold text-ink">{p.name}</span>
                      <span className="text-xs text-ink-dim">· {p.role}</span>
                      <StatusDot state={state} size={6} pulse={state === "working"} />
                    </div>
                    <div className="text-[11px] text-ink-dimmer mt-0.5 font-mono">{a.name}</div>
                    <div className="mt-2 flex flex-wrap gap-3 text-[11px] text-ink-dim font-mono">
                      <span>{a.tasks || 0} tasks</span>
                      <span>{fmtTokens(a.tokens)}</span>
                      <span>{fmtCost(a.tokens)}</span>
                      <span>{a.last_active ? `last ${fmtRelative(a.last_active)}` : "never used"}</span>
                    </div>
                    {lastTask && (
                      <div className="mt-2 text-[12px] text-ink-dim leading-snug">
                        <span className="text-ink-dimmer">Last task: </span>
                        {truncate(lastTask.brief, 120)}
                      </div>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
        <footer className="px-4 sm:px-5 py-3 border-t border-white/8 text-[11px] text-ink-dimmer leading-relaxed">
          Hire: write a new <code className="font-mono text-ink-dim">agent-*.md</code> in{" "}
          <code className="font-mono text-ink-dim">tution/.claude/agents/</code>. Fire: move to{" "}
          <code className="font-mono text-ink-dim">_archived/</code>.
        </footer>
      </aside>
    </div>
  );
}

// ───────────────────────────────────────────────────────────────────────────────
// Search palette (⌘K)
// ───────────────────────────────────────────────────────────────────────────────
function SearchPalette({
  onClose,
  projectQS,
}: {
  onClose: () => void;
  projectQS: string;
}) {
  const [q, setQ] = useState("");
  const [results, setResults] = useState<any[]>([]);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    let alive = true;
    if (!q.trim()) {
      setResults([]);
      return;
    }
    setLoading(true);
    const h = setTimeout(async () => {
      try {
        const r = await fetch(`/api/search?q=${encodeURIComponent(q.trim())}&limit=30${projectQS}`);
        const j = await r.json();
        if (!alive) return;
        setResults(j.results || []);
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
    <div className="fixed inset-0 z-40 flex items-start justify-center pt-12 sm:pt-24 px-3 sm:px-6 pt-safe">
      <button type="button" aria-label="Close" onClick={onClose} className="absolute inset-0 bg-black/60 backdrop-blur-sm" />
      <div className="relative w-full max-w-xl rounded-3xl glass-strong shadow-glass overflow-hidden">
        <div className="flex items-center gap-3 px-4 py-3 border-b border-white/8">
          <Search className="w-4 h-4 text-ink-dim" />
          <input
            autoFocus
            type="search"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Search briefs and reports…"
            className="flex-1 bg-transparent text-sm text-ink placeholder:text-ink-dimmer focus:outline-none"
          />
          <button
            type="button"
            onClick={onClose}
            aria-label="Close search"
            className="text-[10px] uppercase tracking-wider text-ink-dimmer bg-white/5 rounded px-1.5 py-0.5 font-mono cursor-pointer hover:text-ink-dim transition-colors"
          >
            Esc
          </button>
        </div>
        <div className="max-h-[55vh] overflow-auto p-2">
          {!q && (
            <p className="text-[12px] text-ink-dimmer px-3 py-4">
              Try "razorpay", "login", "type error", an agent name…
            </p>
          )}
          {q && loading && (
            <p className="text-[12px] text-ink-dimmer px-3 py-4">Searching…</p>
          )}
          {q && !loading && results.length === 0 && (
            <p className="text-[12px] text-ink-dimmer px-3 py-4">No matches.</p>
          )}
          <ul>
            {results.map((r) => {
              const p = getPersona(r.agent);
              return (
                <li
                  key={r.id}
                  className="px-3 py-2.5 rounded-xl hover:bg-white/5 cursor-pointer transition-colors"
                >
                  <div className="flex items-center gap-2 text-[11px] text-ink-dimmer mb-1">
                    <Avatar persona={p} size={18} />
                    <span>{p.name}</span>
                    <span className="text-ink-dimmer">·</span>
                    <span className="font-mono">{fmtRelative(r.ts)}</span>
                  </div>
                  <p
                    className="text-sm text-ink-dim leading-snug [&_mark]:bg-brand/30 [&_mark]:text-ink [&_mark]:rounded [&_mark]:px-0.5"
                    dangerouslySetInnerHTML={{
                      __html: r.hit_text || r.hit_brief || r.hit_report || "",
                    }}
                  />
                </li>
              );
            })}
          </ul>
        </div>
      </div>
    </div>
  );
}

// ───────────────────────────────────────────────────────────────────────────────
// Helpers
// ───────────────────────────────────────────────────────────────────────────────
function summarize(data: DashboardData, feed: FeedItem[]) {
  const working = data.agents.filter((a) => a.in_progress > 0).length;
  const inProgressTasks = data.tasks.filter((t) => t.status === "in_progress").length;
  const lastReport = [...feed].reverse().find((e) => e.kind === "report");
  if (working > 0 || inProgressTasks > 0) {
    return {
      status: "working",
      subtitle: `${working || inProgressTasks} task${(working || inProgressTasks) === 1 ? "" : "s"} in progress`,
      statusLong: `Team is working — ${working || inProgressTasks} active task${
        (working || inProgressTasks) === 1 ? "" : "s"
      }.`,
    };
  }
  if (lastReport && lastReport.report && /FOUND|FAIL|issues|BUG/i.test(lastReport.report)) {
    return {
      status: "needs review",
      subtitle: `Last verdict from ${getPersona(lastReport.agent).name}: issues found`,
      statusLong: `Team idle. Last check by ${getPersona(lastReport.agent).name} flagged issues.`,
    };
  }
  if (lastReport) {
    return {
      status: "idle",
      subtitle: `Last task by ${getPersona(lastReport.agent).name}: done`,
      statusLong: `Team idle. Last task done by ${getPersona(lastReport.agent).name}.`,
    };
  }
  return {
    status: "idle",
    subtitle: "No work yet today",
    statusLong: "Team idle. Ask the Planner for something to start.",
  };
}

function buildBubbles(feed: FeedItem[], showSystem: boolean): Bubble[] {
  const bubbles: Bubble[] = [];
  for (const ev of feed) {
    switch (ev.kind) {
      case "user_prompt":
        bubbles.push({
          ev,
          speaker: "you",
          body: ev.text || "(empty prompt)",
          tone: "brand",
        });
        break;
      case "spawn":
        bubbles.push({
          ev,
          speaker: "planner",
          body: ev.brief || "(brief omitted)",
          tone: "brand",
        });
        break;
      case "report":
        bubbles.push({
          ev,
          speaker: "worker",
          workerSlug: ev.agent || undefined,
          body: ev.report || "(no report)",
          tone:
            ev.report && /FOUND|FAIL|BUG|issues|critical/i.test(ev.report) ? "warn" : "ok",
          hasIssues:
            !!ev.report && /FOUND|FAIL|BUG|issues|critical|needs-fix/i.test(ev.report),
        });
        break;
      case "hire":
        if (showSystem)
          bubbles.push({
            ev,
            speaker: "system",
            body: `Hired ${getPersona(ev.agent).name} (${ev.agent})`,
            tone: "ok",
          });
        break;
      case "fire":
        if (showSystem)
          bubbles.push({
            ev,
            speaker: "system",
            body: `Archived ${getPersona(ev.agent).name} (${ev.agent})`,
            tone: "warn",
          });
        break;
      case "note":
        if (showSystem)
          bubbles.push({
            ev,
            speaker: "system",
            body: ev.text || "note",
            tone: "neutral",
          });
        break;
      case "session_start":
        if (showSystem)
          bubbles.push({
            ev,
            speaker: "system",
            body: "Session started",
            tone: "neutral",
          });
        break;
      case "session_end":
        if (showSystem)
          bubbles.push({
            ev,
            speaker: "system",
            body: "Session ended",
            tone: "neutral",
          });
        break;
      // tool_use, stop, etc. — hidden by default
      default:
        break;
    }
  }
  return bubbles;
}

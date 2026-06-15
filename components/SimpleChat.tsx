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
  Send,
} from "lucide-react";
import type { DashboardData, FeedItem, AgentSummary, TaskListItem } from "@/lib/queries";
import { fmtDur, fmtTokens, fmtCost, fmtRelative, fmtTs, truncate, classNames } from "@/lib/format";
import { getPersona, PLANNER, CEO, PERSONAS } from "@/lib/personas";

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

  // Auto-scroll to bottom on new feed when user is already near bottom
  useEffect(() => {
    if (!autoScroll) return;
    bottomRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [feed, autoScroll]);

  // Detect manual scroll-away on the WINDOW → disable auto-scroll
  useEffect(() => {
    const onScroll = () => {
      const doc = document.documentElement;
      const distance = doc.scrollHeight - (window.scrollY + window.innerHeight);
      setAutoScroll(distance < 120);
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
    <main className="min-h-screen flex flex-col bg-bg">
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
          <EmptyState />
        ) : (
          <Timeline bubbles={bubbles} expanded={expanded} setExpanded={setExpanded} />
        )}
        <div ref={bottomRef} />
      </div>

      {!autoScroll && (
        <button
          type="button"
          onClick={() => {
            setAutoScroll(true);
            bottomRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
          }}
          className="fixed bottom-20 sm:bottom-24 left-1/2 -translate-x-1/2 z-10 inline-flex items-center gap-1.5 px-3 py-2 rounded-full bg-brand text-bg text-xs font-semibold shadow-card hover:bg-brand-hi active:scale-95"
        >
          <ArrowDown className="w-3.5 h-3.5" />
          Jump to latest
        </button>
      )}

      <Composer projectQS={projectQS} />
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
    <div
      className={classNames(
        "border-b text-[12px] px-3 sm:px-5 py-2 flex items-center gap-2",
        over
          ? "bg-bad/15 border-bad/40 text-bad"
          : "bg-warn/10 border-warn/40 text-warn"
      )}
    >
      <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
      <span className="truncate">
        {over ? "Over" : "Approaching"} daily budget — {fmtCost(budget.today_tokens)}
        {" / "}${budget.daily_limit.toFixed(2)} ({Math.round(budget.used_pct * 100)}%)
      </span>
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
    <header className="sticky top-0 z-20 backdrop-blur-md bg-bg/80 border-b border-bg-border/60 pt-safe">
      <div className="max-w-3xl mx-auto px-3 sm:px-5 py-3 sm:py-3.5 flex items-center gap-2 sm:gap-4">
        <div className="flex items-center gap-2 sm:gap-2.5 min-w-0 flex-1">
          <div
            className="w-8 h-8 shrink-0 rounded-full flex items-center justify-center text-white font-semibold text-sm"
            style={{
              background:
                "conic-gradient(from 220deg at 50% 50%, #7c8cff, #a371f7, #db61a2, #7c8cff)",
            }}
          >
            W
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
            className="hidden md:inline-flex items-center gap-1 px-2 py-1.5 text-[11px] text-ink-dimmer hover:text-ink-dim"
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
        "inline-flex items-center justify-center gap-1.5 h-9 min-w-[36px] px-2 sm:px-2.5 rounded-md border text-[12px] font-medium active:scale-95 transition-transform",
        quiet
          ? "border-transparent text-ink-dimmer hover:text-ink hover:border-bg-border hover:bg-bg-panel"
          : "border-bg-border bg-bg-panel text-ink-dim hover:text-ink hover:bg-bg-panel2"
      )}
    >
      {icon}
      {inlineLabel && <span className="tabular-nums">{label}</span>}
      {!inlineLabel && !srOnly && <span className="hidden sm:inline">{label}</span>}
      {srOnly && <span className="sr-only">{label}</span>}
      {hint && (
        <span className="hidden sm:inline text-[10px] text-ink-dimmer border border-bg-border bg-bg/60 rounded px-1 py-px font-mono">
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
        className="inline-flex items-center gap-1.5 h-9 px-2 sm:px-2.5 rounded-md border border-bg-border bg-bg-panel text-ink-dim hover:text-ink hover:bg-bg-panel2 text-[12px] font-medium active:scale-95 transition-transform"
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
            className="absolute right-0 mt-1 z-40 min-w-[220px] rounded-lg border border-bg-border bg-bg-panel shadow-card overflow-hidden"
          >
            {projects.map((p) => (
              <li key={p.root}>
                <a
                  href={`?project=${encodeURIComponent(p.root)}`}
                  className={classNames(
                    "flex items-center gap-2 px-3 py-2 text-[12px] hover:bg-bg-panel2",
                    p.active ? "text-ink" : "text-ink-dim"
                  )}
                >
                  {p.active ? (
                    <Check className="w-3.5 h-3.5 text-brand shrink-0" />
                  ) : (
                    <span className="w-3.5 h-3.5 shrink-0" />
                  )}
                  <span className="flex-1 truncate">{p.label}</span>
                  <code className="text-[10px] text-ink-dimmer truncate max-w-[120px]">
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
    live: { dot: "bg-ok", label: text },
    connecting: { dot: "bg-warn", label: "connecting…" },
    down: { dot: "bg-bad", label: "offline" },
  }[state];
  return (
    <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full bg-bg-panel2 border border-bg-border text-[10px] font-medium tracking-wide text-ink-dim">
      <span className={classNames("inline-block w-1.5 h-1.5 rounded-full animate-pulse-soft", cfg.dot)} />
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
        className="inline-flex w-12 h-12 sm:w-14 sm:h-14 rounded-2xl items-center justify-center"
        style={{
          background:
            "linear-gradient(160deg, rgba(124,140,255,0.18), rgba(163,113,247,0.18))",
          border: "1px solid rgba(124,140,255,0.4)",
        }}
      >
        <Sparkles className="w-5 h-5 sm:w-6 sm:h-6 text-brand" />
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

function EmptyState() {
  return (
    <div className="text-center py-16">
      <p className="text-sm text-ink-dim">
        Nothing yet. Open Claude from <code className="text-ink">~/Desktop/tution</code> and ask
        the Planner for something — it shows up here as it happens.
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
    <div className="flex items-center gap-3 my-6 text-[11px] uppercase tracking-wider text-ink-dimmer">
      <span className="flex-1 h-px bg-bg-border/60" />
      {label}
      <span className="flex-1 h-px bg-bg-border/60" />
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
      <Avatar persona={persona} hidden={stacked} />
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
            <span className="text-[11px] text-ink-dimmer" title={fmtTs(bubble.ev.ts)}>
              {fmtRelative(bubble.ev.ts)}
            </span>
          </div>
        )}
        <button
          type="button"
          onClick={long || bubble.ev.task_id ? onToggle : undefined}
          className={classNames(
            "text-left px-4 py-3 rounded-2xl border text-sm leading-relaxed transition-colors group",
            bubbleClasses(tone, isYou),
            (long || bubble.ev.task_id) && "cursor-pointer hover:brightness-110"
          )}
        >
          {bubble.speaker === "worker" && bubble.hasIssues && (
            <span className="inline-flex items-center gap-1 mb-1.5 px-1.5 py-0.5 rounded text-[10px] uppercase tracking-wider font-semibold border border-warn/40 bg-warn/10 text-warn">
              issues found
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
                "mt-2 flex items-center gap-3 text-[11px]",
                isYou ? "justify-end text-ink-dimmer" : "text-ink-dimmer"
              )}
            >
              {bubble.ev.tokens ? <span>{fmtTokens(bubble.ev.tokens)} tok</span> : null}
              {bubble.ev.duration_ms ? <span>{fmtDur(bubble.ev.duration_ms)}</span> : null}
              {bubble.ev.tokens ? <span>{fmtCost(bubble.ev.tokens)}</span> : null}
              {long && (
                <span className="ml-auto inline-flex items-center gap-1 text-brand">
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
    return "bg-brand text-bg border-brand/60 [&_*]:!text-bg/90";
  }
  switch (tone) {
    case "ok":
      return "bg-bg-panel border-ok/40";
    case "warn":
      return "bg-bg-panel border-warn/50";
    case "bad":
      return "bg-bg-panel border-bad/50";
    case "brand":
      return "bg-bg-panel border-bg-border";
    default:
      return "bg-bg-panel border-bg-border";
  }
}

function Avatar({ persona, hidden }: { persona: ReturnType<typeof getPersona>; hidden?: boolean }) {
  if (hidden) return <div className="w-7 h-7 shrink-0" aria-hidden />;
  return (
    <div
      className="w-7 h-7 shrink-0 rounded-full flex items-center justify-center text-xs font-semibold ring-1 ring-black/30"
      style={{ background: persona.color, color: "#0b0d10" }}
      title={`${persona.name} — ${persona.role}`}
    >
      {persona.name[0]}
    </div>
  );
}

function SystemNote({ bubble }: { bubble: Bubble }) {
  return (
    <div className="fade-up my-2 text-center">
      <span className="inline-flex items-center gap-1.5 text-[11px] text-ink-dimmer px-3 py-1 rounded-full bg-bg-panel/60 border border-bg-border/60">
        {bubble.body}
      </span>
    </div>
  );
}

// ───────────────────────────────────────────────────────────────────────────────
// Composer — queue a prompt for the next Planner session
// ───────────────────────────────────────────────────────────────────────────────
function Composer({ projectQS }: { projectQS: string }) {
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [flash, setFlash] = useState<"queued" | "error" | null>(null);

  async function send() {
    const t = text.trim();
    if (!t || busy) return;
    setBusy(true);
    setFlash(null);
    try {
      const qs = projectQS.replace(/^&/, "?");
      const r = await fetch(`/api/queue${qs}`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ prompt: t }),
      });
      if (r.ok) {
        setText("");
        setFlash("queued");
        setTimeout(() => setFlash(null), 2000);
      } else {
        setFlash("error");
      }
    } catch {
      setFlash("error");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="sticky bottom-[40px] sm:bottom-[44px] backdrop-blur-md bg-bg/80 border-t border-bg-border/60 z-10">
      <div className="max-w-3xl mx-auto px-3 sm:px-5 py-2 flex items-center gap-2">
        <input
          type="text"
          value={text}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey) {
              e.preventDefault();
              send();
            }
          }}
          placeholder="Queue a prompt for the Planner…  (delivered at next session start)"
          className="flex-1 bg-bg-panel2 border border-bg-border rounded-full px-4 py-2 text-[13px] text-ink placeholder:text-ink-dimmer focus:outline-none focus:border-brand"
        />
        <button
          type="button"
          onClick={send}
          disabled={busy || !text.trim()}
          aria-label="Queue prompt"
          className="w-10 h-10 inline-flex items-center justify-center rounded-full bg-brand text-bg disabled:opacity-30 active:scale-95 transition-transform"
        >
          <Send className="w-4 h-4" />
        </button>
      </div>
      {flash && (
        <div
          className={classNames(
            "max-w-3xl mx-auto px-3 sm:px-5 pb-2 text-[11px]",
            flash === "queued" ? "text-ok" : "text-bad"
          )}
        >
          {flash === "queued"
            ? "Queued. Planner picks it up at next session start."
            : "Couldn't queue. Check server logs."}
        </div>
      )}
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
    <footer className="sticky bottom-0 backdrop-blur-md bg-bg/85 border-t border-bg-border/60 pb-safe">
      <div className="max-w-3xl mx-auto px-3 sm:px-5 py-2.5 sm:py-3 flex items-center gap-3 sm:gap-4">
        <div className="flex items-center gap-2 text-[12px] text-ink-dim min-w-0">
          <Activity className="w-3.5 h-3.5 text-brand shrink-0" />
          <span className="truncate">{summary.statusLong}</span>
        </div>
        <div className="ml-auto flex items-center gap-2 sm:gap-4 text-[11px] text-ink-dimmer shrink-0">
          <span className="inline-flex items-center gap-1.5">
            <CircleDollarSign className="w-3 h-3" />
            <span className="tabular-nums">{fmtCost(data.cost.total_tokens)}</span>
          </span>
          <span className="hidden sm:inline">{data.agents.filter((a) => a.status === "active").length} active</span>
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
      <aside className="w-full sm:w-[420px] max-w-full bg-bg-panel border-l border-bg-border flex flex-col pt-safe pb-safe">
        <header className="px-4 sm:px-5 py-3 sm:py-4 border-b border-bg-border flex items-center justify-between">
          <h3 className="text-sm font-semibold flex items-center gap-2">
            <Users className="w-4 h-4 text-brand" /> Your team
          </h3>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="w-9 h-9 inline-flex items-center justify-center rounded text-ink-dim hover:text-ink hover:bg-bg-panel2 active:scale-95"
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
                className="rounded-xl border border-bg-border bg-bg-panel2/40 p-4"
              >
                <div className="flex items-start gap-3">
                  <div
                    className="w-10 h-10 rounded-full flex items-center justify-center text-base font-semibold ring-1 ring-black/30 shrink-0"
                    style={{ background: p.color, color: "#0b0d10" }}
                  >
                    {p.name[0]}
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2">
                      <span className="text-sm font-semibold text-ink">{p.name}</span>
                      <span className="text-xs text-ink-dim">· {p.role}</span>
                      <DrawerDot state={state} />
                    </div>
                    <div className="text-[11px] text-ink-dimmer mt-0.5 font-mono">{a.name}</div>
                    <div className="mt-2 flex flex-wrap gap-3 text-[11px] text-ink-dim">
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
        <footer className="px-4 sm:px-5 py-3 border-t border-bg-border text-[11px] text-ink-dimmer leading-relaxed">
          Hire: write a new <code className="text-ink-dim">agent-*.md</code> in{" "}
          <code className="text-ink-dim">tution/.claude/agents/</code>. Fire: move to{" "}
          <code className="text-ink-dim">_archived/</code>.
        </footer>
      </aside>
    </div>
  );
}

function DrawerDot({ state }: { state: "active" | "working" | "idle" | "archived" }) {
  const color = {
    active: "bg-ok",
    working: "bg-brand animate-pulse-soft",
    idle: "bg-idle",
    archived: "bg-bg-border",
  }[state];
  return <span className={classNames("inline-block w-1.5 h-1.5 rounded-full", color)} />;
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
      <div className="relative w-full max-w-xl rounded-2xl border border-bg-border bg-bg-panel shadow-card overflow-hidden">
        <div className="flex items-center gap-3 px-4 py-3 border-b border-bg-border">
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
            className="text-[10px] uppercase tracking-wider text-ink-dimmer border border-bg-border rounded px-1.5 py-0.5"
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
                  className="px-3 py-2.5 rounded-lg hover:bg-bg-panel2 cursor-pointer"
                >
                  <div className="flex items-center gap-2 text-[11px] text-ink-dimmer mb-1">
                    <span
                      className="inline-flex w-4 h-4 rounded-full items-center justify-center text-[10px] font-semibold"
                      style={{ background: p.color, color: "#0b0d10" }}
                    >
                      {p.name[0]}
                    </span>
                    <span>{p.name}</span>
                    <span className="text-ink-dimmer">·</span>
                    <span>{fmtRelative(r.ts)}</span>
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

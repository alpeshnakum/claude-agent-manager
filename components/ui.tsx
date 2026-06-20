"use client";
import { classNames } from "@/lib/format";
import type { Persona } from "@/lib/personas";

export function Card({
  children,
  className,
  title,
  accessory,
}: {
  children: React.ReactNode;
  className?: string;
  title?: React.ReactNode;
  accessory?: React.ReactNode;
}) {
  return (
    <section
      className={classNames(
        "glass rounded-2xl shadow-glass",
        className
      )}
    >
      {title !== undefined && (
        <header className="flex items-center justify-between px-4 py-3 border-b border-white/8">
          <h2 className="text-sm font-semibold text-ink tracking-wide">{title}</h2>
          {accessory}
        </header>
      )}
      <div className="p-4">{children}</div>
    </section>
  );
}

export function GlassCard({
  children,
  className,
  ring = false,
}: {
  children: React.ReactNode;
  className?: string;
  ring?: boolean;
}) {
  return (
    <div
      className={classNames(
        "glass rounded-2xl shadow-glass",
        ring && "glass-ring",
        className
      )}
    >
      {children}
    </div>
  );
}

// Circular, color-tinted avatar with the persona's Lucide role icon.
export function Avatar({
  persona,
  size = 36,
  className,
}: {
  persona: Persona;
  size?: number;
  className?: string;
}) {
  const Icon = persona.icon;
  const style: React.CSSProperties = {
    width: size,
    height: size,
    background: `radial-gradient(120% 120% at 30% 20%, ${persona.color}33, ${persona.color}14)`,
    border: `1px solid ${persona.color}66`,
    boxShadow: `0 0 18px -6px ${persona.color}80`,
  };
  return (
    <span
      className={classNames(
        "inline-flex shrink-0 items-center justify-center rounded-full",
        className
      )}
      style={style}
      title={`${persona.name} · ${persona.role}`}
      aria-label={`${persona.name}, ${persona.role}`}
    >
      <Icon size={Math.round(size * 0.5)} strokeWidth={2} style={{ color: persona.color }} />
    </span>
  );
}

export function StatusDot({
  state,
  size = 8,
  pulse = false,
}: {
  state: "active" | "working" | "idle" | "archived" | "ok" | "warn" | "bad";
  size?: number;
  pulse?: boolean;
}) {
  const color = {
    active: "bg-ok",
    working: "bg-brand",
    idle: "bg-idle",
    archived: "bg-bg-border",
    ok: "bg-ok",
    warn: "bg-warn",
    bad: "bg-bad",
  }[state];
  const glow = {
    active: "shadow-[0_0_10px_2px_rgba(63,185,80,0.6)]",
    working: "shadow-[0_0_10px_2px_rgba(124,140,255,0.6)]",
    idle: "",
    archived: "",
    ok: "shadow-[0_0_10px_2px_rgba(63,185,80,0.6)]",
    warn: "shadow-[0_0_10px_2px_rgba(210,153,34,0.6)]",
    bad: "shadow-[0_0_10px_2px_rgba(248,81,73,0.6)]",
  }[state];
  return (
    <span
      className={classNames(
        "inline-block rounded-full shrink-0",
        color,
        glow,
        pulse && "animate-pulse-soft"
      )}
      style={{ width: size, height: size }}
      aria-hidden
    />
  );
}

export function Pill({
  children,
  tone = "neutral",
}: {
  children: React.ReactNode;
  tone?: "neutral" | "ok" | "warn" | "bad" | "brand";
}) {
  const cls = {
    neutral: "border-white/10 bg-white/5 text-ink-dim",
    ok: "border-ok/40 bg-ok/10 text-ok",
    warn: "border-warn/40 bg-warn/10 text-warn",
    bad: "border-bad/40 bg-bad/10 text-bad",
    brand: "border-brand/40 bg-brand/10 text-brand-hi",
  }[tone];
  return (
    <span
      className={classNames(
        "inline-flex items-center gap-1 px-1.5 py-0.5 text-[10px] uppercase tracking-wider font-semibold rounded-md border",
        cls
      )}
    >
      {children}
    </span>
  );
}

export function TabList({
  tabs,
  current,
  onChange,
}: {
  tabs: { id: string; label: string; count?: number; icon?: React.ReactNode }[];
  current: string;
  onChange: (id: string) => void;
}) {
  return (
    <nav className="flex items-center gap-1 px-4 border-b border-white/8 glass-soft sticky top-0 z-10">
      {tabs.map((t) => {
        const active = t.id === current;
        return (
          <button
            key={t.id}
            type="button"
            onClick={() => onChange(t.id)}
            className={classNames(
              "relative flex items-center gap-2 px-3 py-3 text-xs font-medium tracking-wide uppercase transition-colors cursor-pointer",
              active ? "text-ink" : "text-ink-dim hover:text-ink"
            )}
          >
            {t.icon}
            <span>{t.label}</span>
            {typeof t.count === "number" && (
              <span
                className={classNames(
                  "text-[10px] rounded-full px-1.5 py-0.5",
                  active ? "bg-brand/20 text-brand-hi" : "bg-white/5 text-ink-dimmer"
                )}
              >
                {t.count}
              </span>
            )}
            {active && (
              <span className="absolute left-2 right-2 -bottom-px h-0.5 rounded-full bg-gradient-to-r from-brand to-aurora-violet" />
            )}
          </button>
        );
      })}
    </nav>
  );
}

export function Empty({ title, hint }: { title: string; hint?: React.ReactNode }) {
  return (
    <div className="text-center py-12 px-6">
      <div className="inline-flex w-10 h-10 items-center justify-center rounded-full border border-white/10 bg-white/5 mb-3">
        <span className="text-ink-dimmer text-lg">∅</span>
      </div>
      <p className="text-sm text-ink-dim">{title}</p>
      {hint && <p className="text-xs text-ink-dimmer mt-1">{hint}</p>}
    </div>
  );
}

export function KV({
  k,
  v,
  className,
}: {
  k: React.ReactNode;
  v: React.ReactNode;
  className?: string;
}) {
  return (
    <div className={classNames("flex items-baseline justify-between gap-3", className)}>
      <span className="text-[11px] uppercase tracking-wider text-ink-dimmer">{k}</span>
      <span className="text-sm text-ink font-medium font-mono">{v}</span>
    </div>
  );
}

export function Sparkbar({
  values,
  max,
  height = 28,
}: {
  values: number[];
  max?: number;
  height?: number;
}) {
  const m = max ?? Math.max(1, ...values);
  return (
    <div className="flex items-end gap-0.5" style={{ height }}>
      {values.map((v, i) => (
        <div
          key={i}
          className="bg-brand/50 hover:bg-brand transition-colors w-1.5 rounded-sm"
          style={{ height: `${Math.max(2, (v / m) * height)}px` }}
          title={String(v)}
        />
      ))}
    </div>
  );
}

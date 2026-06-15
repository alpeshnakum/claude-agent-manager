// Lightweight formatters shared by server queries + client components.

export function fmtTs(s?: string | null): string {
  if (!s) return "—";
  return s.slice(0, 16).replace("T", " ");
}

export function fmtTsTime(s?: string | null): string {
  if (!s) return "—";
  return s.slice(11, 16);
}

export function fmtRelative(s?: string | null): string {
  if (!s) return "—";
  const t = Date.parse(s);
  if (Number.isNaN(t)) return s;
  const diff = Date.now() - t;
  const abs = Math.abs(diff);
  const sign = diff >= 0 ? "" : "in ";
  const mk = (n: number, u: string) => `${sign}${n}${u}${diff >= 0 ? " ago" : ""}`;
  if (abs < 60_000) return diff >= 0 ? "just now" : "in <1m";
  if (abs < 3_600_000) return mk(Math.round(abs / 60_000), "m");
  if (abs < 86_400_000) return mk(Math.round(abs / 3_600_000), "h");
  if (abs < 7 * 86_400_000) return mk(Math.round(abs / 86_400_000), "d");
  return fmtTs(s);
}

export function fmtDur(ms?: number | null): string {
  if (!ms) return "—";
  if (ms < 1000) return ms + "ms";
  const s = Math.round(ms / 100) / 10;
  if (s < 60) return s + "s";
  const m = Math.floor(s / 60);
  const r = Math.round(s - m * 60);
  return m + "m" + (r ? r + "s" : "");
}

export function fmtTokens(n?: number | null): string {
  if (!n) return "—";
  if (n < 1000) return String(n);
  if (n < 1_000_000) return (n / 1000).toFixed(1) + "k";
  return (n / 1_000_000).toFixed(2) + "M";
}

// Anthropic pricing varies by model; we don't know which model ran. Use a blended
// approximation for sonnet-class (USD per million tokens). Override via env if needed.
const COST_PER_MTOK = Number(process.env.WORKFORCE_COST_PER_MTOK || 6.0);
export function fmtCost(tokens?: number | null): string {
  if (!tokens) return "$0.00";
  return "$" + ((tokens / 1_000_000) * COST_PER_MTOK).toFixed(2);
}

export function truncate(s: string | null | undefined, n: number): string {
  if (s == null) return "";
  const t = String(s).replace(/\s+/g, " ");
  return t.length > n ? t.slice(0, n - 1) + "…" : t;
}

export function classNames(...arr: (string | false | null | undefined)[]): string {
  return arr.filter(Boolean).join(" ");
}

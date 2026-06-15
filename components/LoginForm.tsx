"use client";
import { useState } from "react";

export default function LoginForm() {
  const [password, setPassword] = useState("");
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    setErr(null);
    try {
      const r = await fetch("/api/auth", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ password }),
      });
      if (r.ok) {
        const next =
          new URLSearchParams(location.search).get("next") || "/";
        location.href = next.startsWith("/") ? next : "/";
        return;
      }
      setErr("Wrong password");
    } catch (e: any) {
      setErr(e?.message || "Network error");
    } finally {
      setBusy(false);
    }
  }

  return (
    <form
      onSubmit={submit}
      className="border border-bg-border bg-bg-panel rounded-2xl p-5 shadow-card space-y-3"
    >
      <label className="block">
        <span className="text-[11px] uppercase tracking-wider text-ink-dimmer">
          Password
        </span>
        <input
          autoFocus
          type="password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          autoComplete="current-password"
          className="mt-1 w-full bg-bg-panel2 border border-bg-border rounded-lg px-3 py-2.5 text-sm text-ink placeholder:text-ink-dimmer focus:outline-none focus:border-brand"
          placeholder="••••••••"
        />
      </label>
      {err && <p className="text-[12px] text-bad">{err}</p>}
      <button
        type="submit"
        disabled={busy || password.length < 1}
        className="w-full bg-brand text-bg font-semibold text-sm rounded-lg py-2.5 disabled:opacity-40 active:scale-[0.98]"
      >
        {busy ? "Signing in…" : "Sign in"}
      </button>
      <p className="text-[10px] text-ink-dimmer text-center pt-1 leading-relaxed">
        Password = the value of <code className="text-ink-dim">WORKFORCE_PASSWORD</code>{" "}
        you set when starting the server. Unset = no auth.
      </p>
    </form>
  );
}

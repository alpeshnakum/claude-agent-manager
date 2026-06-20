import { loadDashboard } from "@/lib/queries";
import SimpleChat from "@/components/SimpleChat";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export default async function Page({
  searchParams,
}: {
  searchParams: { project?: string };
}) {
  const project = searchParams?.project;
  let data;
  let error: string | null = null;
  try {
    data = loadDashboard(project);
  } catch (e) {
    error = (e as Error).message || String(e);
  }

  if (error || !data) {
    return (
      <main className="min-h-screen flex items-center justify-center p-8">
        <div className="max-w-xl border border-bg-border bg-bg-panel rounded-xl p-6 shadow-card">
          <h1 className="text-lg font-semibold mb-2 text-bad">Cannot open workforce DB</h1>
          <p className="text-sm text-ink-dim leading-relaxed">{error || "Unknown error"}</p>
          <p className="text-xs text-ink-dimmer mt-4">
            Default project: <code className="text-ink">{process.env.WORKFORCE_PROJECT || "(unset)"}</code>.
            Override with <code className="text-ink">WORKFORCE_DB</code> or{" "}
            <code className="text-ink">WORKFORCE_PROJECT</code> env vars.
          </p>
        </div>
      </main>
    );
  }

  return <SimpleChat initial={data} />;
}

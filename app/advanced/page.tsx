import { loadDashboard } from "@/lib/queries";
import Dashboard from "@/components/Dashboard";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export default async function AdvancedPage({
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
        </div>
      </main>
    );
  }
  return <Dashboard initial={data} />;
}

import LoginForm from "@/components/LoginForm";

export const dynamic = "force-dynamic";
export const runtime = "edge";

export default function LoginPage() {
  return (
    <main className="min-h-screen flex items-center justify-center p-6 bg-bg">
      <div className="w-full max-w-sm">
        <div className="text-center mb-6">
          <div
            className="inline-flex w-14 h-14 rounded-full items-center justify-center text-white font-semibold text-lg mb-3"
            style={{
              background:
                "conic-gradient(from 220deg at 50% 50%, #7c8cff, #a371f7, #db61a2, #7c8cff)",
            }}
          >
            W
          </div>
          <h1 className="text-lg font-semibold tracking-tight">Workforce</h1>
          <p className="mt-1 text-[12px] text-ink-dimmer">Sign in to view your team</p>
        </div>
        <LoginForm />
      </div>
    </main>
  );
}

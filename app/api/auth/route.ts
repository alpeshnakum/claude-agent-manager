import { NextRequest, NextResponse } from "next/server";
import { AUTH_COOKIE, getSecret, makeToken } from "@/lib/auth-cookie";

export const runtime = "edge";
export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  const secret = getSecret();
  if (!secret) {
    return NextResponse.json({ ok: true, disabled: true });
  }
  let body: any = {};
  try {
    body = await req.json();
  } catch {}
  const password = String(body?.password || "");
  if (password !== secret) {
    return NextResponse.json({ ok: false }, { status: 401 });
  }
  const token = await makeToken(secret);
  const res = NextResponse.json({ ok: true });
  res.cookies.set(AUTH_COOKIE, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: req.nextUrl.protocol === "https:",
    path: "/",
    maxAge: 14 * 24 * 60 * 60,
  });
  return res;
}

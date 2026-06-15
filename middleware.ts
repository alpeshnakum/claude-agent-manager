import { NextRequest, NextResponse } from "next/server";
import { AUTH_COOKIE, getSecret, verifyToken } from "@/lib/auth-cookie";

// Edge runtime middleware. Gates everything except /login + /api/auth + /api/logout
// + static assets + manifest/icons. If WORKFORCE_PASSWORD env var is unset, auth is
// disabled entirely.

const PUBLIC_PATHS = [
  "/login",
  "/api/auth",
  "/api/logout",
  "/manifest.webmanifest",
  "/favicon.ico",
  "/icon.svg",
  "/apple-icon.png",
];

function isPublicPath(pathname: string): boolean {
  if (PUBLIC_PATHS.includes(pathname)) return true;
  if (pathname.startsWith("/_next/")) return true;
  if (pathname.startsWith("/icon-")) return true;
  return false;
}

export async function middleware(req: NextRequest) {
  const { pathname } = req.nextUrl;
  if (isPublicPath(pathname)) return NextResponse.next();

  const secret = getSecret();
  if (!secret) return NextResponse.next(); // auth disabled

  const token = req.cookies.get(AUTH_COOKIE)?.value;
  const ok = await verifyToken(token, secret);
  if (ok) return NextResponse.next();

  if (pathname.startsWith("/api/")) {
    return new NextResponse(JSON.stringify({ error: "unauthorized" }), {
      status: 401,
      headers: { "content-type": "application/json" },
    });
  }
  const loginUrl = req.nextUrl.clone();
  loginUrl.pathname = "/login";
  loginUrl.searchParams.set("next", pathname + req.nextUrl.search);
  return NextResponse.redirect(loginUrl);
}

export const config = {
  matcher: ["/((?!_next/static|_next/image).*)"],
};

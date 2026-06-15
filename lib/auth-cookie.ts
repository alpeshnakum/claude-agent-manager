// Edge-runtime-safe (Web Crypto) HMAC token used as the session cookie value.
// Cookie format: <hex sig>.<iat ms>
// Sig = HMAC-SHA256(WORKFORCE_PASSWORD, `wf|${iat}`).

const COOKIE_NAME = "wf_auth";
const VALID_MS = 14 * 24 * 60 * 60 * 1000; // 14 days

export const AUTH_COOKIE = COOKIE_NAME;

async function hmacHex(secret: string, message: string): Promise<string> {
  const enc = new TextEncoder();
  const key = await crypto.subtle.importKey(
    "raw",
    enc.encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign", "verify"]
  );
  const sig = await crypto.subtle.sign("HMAC", key, enc.encode(message));
  return Array.from(new Uint8Array(sig))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

export async function makeToken(secret: string): Promise<string> {
  const iat = Date.now();
  const sig = await hmacHex(secret, `wf|${iat}`);
  return `${sig}.${iat}`;
}

export async function verifyToken(token: string | undefined | null, secret: string): Promise<boolean> {
  if (!token) return false;
  const idx = token.lastIndexOf(".");
  if (idx <= 0) return false;
  const sig = token.slice(0, idx);
  const iatStr = token.slice(idx + 1);
  const iat = Number(iatStr);
  if (!Number.isFinite(iat)) return false;
  if (Date.now() - iat > VALID_MS) return false;
  const expected = await hmacHex(secret, `wf|${iat}`);
  // constant-time compare
  if (expected.length !== sig.length) return false;
  let diff = 0;
  for (let i = 0; i < expected.length; i++) {
    diff |= expected.charCodeAt(i) ^ sig.charCodeAt(i);
  }
  return diff === 0;
}

// Always reads from process.env on the request handler / middleware side.
export function getSecret(): string | null {
  const v = process.env.WORKFORCE_PASSWORD;
  if (!v) return null;
  if (v.length < 4) return null; // too weak — treat as unset
  return v;
}

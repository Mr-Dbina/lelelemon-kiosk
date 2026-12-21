import { fail } from "./responses";

// shortcut: in-memory, per serverless instance (Doc 2 Section 3.2). The DB lockout is the real login
// control; move to a shared store (e.g. Redis) if abuse shows up.
const buckets = new Map<string, { tokens: number; at: number }>();

/** Token bucket refilling `perMinute` tokens a minute. Returns false when the key is out of tokens. */
export function takeToken(key: string, perMinute: number, now = Date.now()): boolean {
  if (buckets.size > 10_000) buckets.clear(); // bound memory; resets everyone, acceptable for best-effort
  const bucket = buckets.get(key) ?? { tokens: perMinute, at: now };
  bucket.tokens = Math.min(perMinute, bucket.tokens + ((now - bucket.at) / 60_000) * perMinute);
  bucket.at = now;
  buckets.set(key, bucket);
  if (bucket.tokens < 1) return false;
  bucket.tokens -= 1;
  return true;
}

export const SYNC_PER_MINUTE = 60;

/**
 * SEC-11 / SEC-13: API-1 and API-2 share one 60/min bucket per IP. Called after the kiosk key check,
 * so a wrong key is always 401 (setup screen) and keyless traffic cannot drain the shop's bucket.
 * The kiosk treats 429 like a 5xx: it keeps the outbox and backs off.
 */
export function limitSync(req: Request): Response | null {
  if (takeToken(`sync:${clientIp(req)}`, SYNC_PER_MINUTE)) return null;
  const res = fail(429, "TOO_MANY_REQUESTS", "Too many sync requests. Try again in a minute.");
  res.headers.set("Retry-After", "60");
  return res;
}

/** First hop of x-forwarded-for (set by the hosting proxy), else x-real-ip. */
export function clientIp(req: Request): string {
  return (
    req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ||
    req.headers.get("x-real-ip") ||
    "unknown"
  );
}

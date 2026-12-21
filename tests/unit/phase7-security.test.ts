import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { rejectCrossOrigin } from "@/lib/api/origin";
import { SYNC_PER_MINUTE, takeToken } from "@/lib/api/rate-limit";

// Phase 7: SEC-7 Origin rule and SEC-11/SEC-13 sync rate limit. No database: the 429 and 401 paths
// return before any query, and the orders route rejects a malformed body before touching the DB.

const KEY = "unit-kiosk-key-0123456789";

// Dummy config so getEnv() succeeds; nothing here connects to a database. Unstubbed after, so it
// never leaks into the integration files.
beforeAll(() => {
  vi.stubEnv("DATABASE_URL", "postgresql://unit:unit@localhost:5432/unit");
  vi.stubEnv("AUTH_SECRET", "u".repeat(32));
  vi.stubEnv("NEXT_PUBLIC_APP_URL", "http://localhost:3000");
  vi.stubEnv("KIOSK_API_KEY", KEY);
});
afterAll(() => vi.unstubAllEnvs());

const mutate = (headers: Record<string, string>, method = "POST") =>
  new Request("http://localhost:3000/api/v1/admin/prices", { method, headers });

async function errorCode(res: Response | null) {
  return res ? ((await res.json()) as { error: { code: string } }).error.code : null;
}

describe("SEC-7 rejectCrossOrigin", () => {
  it("allows a same-origin mutation by Origin (Host or forwarded host)", () => {
    expect(rejectCrossOrigin(mutate({ origin: "http://localhost:3000" }))).toBeNull();
    expect(
      rejectCrossOrigin(
        mutate({ origin: "https://kiosk.example.app", "x-forwarded-host": "kiosk.example.app" }),
      ),
    ).toBeNull();
  });

  it("403s a cross-origin, wrong-port or opaque Origin with the standard envelope", async () => {
    for (const origin of ["https://evil.example", "http://localhost:3001", "null"]) {
      for (const method of ["POST", "PATCH", "DELETE"]) {
        const res = rejectCrossOrigin(mutate({ origin }, method));
        expect(res?.status).toBe(403);
        expect(await res!.json()).toEqual({
          success: false,
          data: null,
          error: { code: "FORBIDDEN_ORIGIN", message: expect.any(String), details: [] },
        });
      }
    }
  });

  it("missing Origin: falls back to Sec-Fetch-Site, and allows non-browser requests with neither", async () => {
    expect(rejectCrossOrigin(mutate({}))).toBeNull();
    expect(rejectCrossOrigin(mutate({ "sec-fetch-site": "same-origin" }))).toBeNull();
    expect(rejectCrossOrigin(mutate({ "sec-fetch-site": "none" }))).toBeNull();
    expect(await errorCode(rejectCrossOrigin(mutate({ "sec-fetch-site": "cross-site" })))).toBe(
      "FORBIDDEN_ORIGIN",
    );
    expect(await errorCode(rejectCrossOrigin(mutate({ "sec-fetch-site": "same-site" })))).toBe(
      "FORBIDDEN_ORIGIN",
    );
  });

  it("never blocks safe methods", () => {
    for (const method of ["GET", "HEAD", "OPTIONS"])
      expect(rejectCrossOrigin(mutate({ origin: "https://evil.example" }, method))).toBeNull();
  });
});

describe("sync rate limit (60/min per IP)", () => {
  const ordersReq = (ip: string, key = KEY) =>
    new Request("http://localhost/api/v1/sync/orders", {
      method: "POST",
      headers: { "content-type": "application/json", "x-kiosk-key": key, "x-forwarded-for": ip },
      body: "{",
    });

  it("allows 60 requests a minute, then 429 with Retry-After and the standard envelope", async () => {
    const { POST } = await import("@/app/api/v1/sync/orders/route");
    const ip = "203.0.113.10";
    for (let i = 0; i < SYNC_PER_MINUTE; i++) expect((await POST(ordersReq(ip))).status).toBe(400);
    const res = await POST(ordersReq(ip));
    expect(res.status).toBe(429);
    expect(res.headers.get("retry-after")).toBe("60");
    expect(await errorCode(res)).toBe("TOO_MANY_REQUESTS");
    // Other IPs keep their own bucket.
    expect((await POST(ordersReq("203.0.113.11"))).status).toBe(400);
  });

  it("checks the key first: a wrong key is 401 even when the bucket is empty, and never drains it", async () => {
    const { GET } = await import("@/app/api/v1/sync/catalog/route");
    const ip = "203.0.113.20";
    const get = (key: string) =>
      GET(
        new Request("http://localhost/api/v1/sync/catalog", {
          headers: { "x-kiosk-key": key, "x-forwarded-for": ip },
        }),
      );
    for (let i = 0; i < 100; i++) expect((await get("wrong-key-0123456789")).status).toBe(401);
    expect(takeToken(`sync:${ip}`, SYNC_PER_MINUTE)).toBe(true); // still full after 100 bad keys
    while (takeToken(`sync:${ip}`, SYNC_PER_MINUTE));
    expect((await get("wrong-key-0123456789")).status).toBe(401);
    const limited = await get(KEY);
    expect(limited.status).toBe(429);
    expect(await errorCode(limited)).toBe("TOO_MANY_REQUESTS");
  });

  it("refills over time", () => {
    const key = "sync:refill";
    const t = 1_000_000;
    for (let i = 0; i < SYNC_PER_MINUTE; i++) expect(takeToken(key, SYNC_PER_MINUTE, t)).toBe(true);
    expect(takeToken(key, SYNC_PER_MINUTE, t)).toBe(false);
    expect(takeToken(key, SYNC_PER_MINUTE, t + 1_000)).toBe(true);
  });
});

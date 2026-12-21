import "fake-indexeddb/auto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { refreshCatalog, storeCatalog } from "@/lib/sync/catalog";
import { CLOCK_DRIFT_LIMIT_MS, clockSkewMs, isClockDrifted } from "@/lib/sync/clock";
import { getMeta, KioskDB, setMeta } from "@/lib/sync/dexie";
import { rejectionReason } from "@/lib/sync/rejected";
import { apiCatalog } from "../fixtures/catalog";

describe("FAIL-12 clock drift", () => {
  const now = Date.parse("2026-12-21T08:00:00Z");

  it("reads server minus device time from an HTTP Date header", () => {
    expect(clockSkewMs("Mon, 21 Dec 2026 08:10:00 GMT", now)).toBe(10 * 60_000);
    expect(clockSkewMs("Mon, 21 Dec 2026 07:57:00 GMT", now)).toBe(-3 * 60_000);
  });

  it("is unknown when the header is missing or garbage", () => {
    expect(clockSkewMs(null, now)).toBeNull();
    expect(clockSkewMs("", now)).toBeNull();
    expect(clockSkewMs("not a date", now)).toBeNull();
  });

  it("flags only more than 5 minutes either way, never an unknown skew", () => {
    expect(isClockDrifted(CLOCK_DRIFT_LIMIT_MS)).toBe(false);
    expect(isClockDrifted(-CLOCK_DRIFT_LIMIT_MS)).toBe(false);
    expect(isClockDrifted(CLOCK_DRIFT_LIMIT_MS + 1000)).toBe(true);
    expect(isClockDrifted(-CLOCK_DRIFT_LIMIT_MS - 1000)).toBe(true);
    expect(isClockDrifted(null)).toBe(false);
    expect(isClockDrifted(undefined)).toBe(false);
  });
});

describe("refreshCatalog stores the skew without touching the API-2 body", () => {
  let db: KioskDB;
  beforeEach(async () => {
    db = new KioskDB(`clock-${crypto.randomUUID()}`);
    await storeCatalog(db, apiCatalog);
    await setMeta(db, "appKey", "valid-key-0123456789");
  });
  afterEach(async () => {
    vi.restoreAllMocks();
    await db.delete();
  });

  const unchanged = (headers: Record<string, string> = {}) =>
    vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValue(
        Response.json({ version: 1, changed: false, stock: apiCatalog.stock }, { headers }),
      );

  it("sets it from the Date header, then clears it when back in tolerance", async () => {
    unchanged({ date: new Date(Date.now() + 20 * 60_000).toUTCString() });
    expect(await refreshCatalog(db)).toBe("unchanged");
    expect(isClockDrifted(await getMeta(db, "clockSkewMs"))).toBe(true);

    vi.restoreAllMocks();
    unchanged({ date: new Date().toUTCString() });
    await refreshCatalog(db);
    expect(isClockDrifted(await getMeta(db, "clockSkewMs"))).toBe(false);
  });

  it("stores unknown (no banner) when the header is absent", async () => {
    unchanged();
    await refreshCatalog(db);
    expect(await getMeta(db, "clockSkewMs")).toBeNull();
  });

  it("leaves the last value alone when offline", async () => {
    await setMeta(db, "clockSkewMs", 0);
    vi.spyOn(globalThis, "fetch").mockRejectedValue(new TypeError("Failed to fetch"));
    expect(await refreshCatalog(db)).toBe("offline");
    expect(await getMeta(db, "clockSkewMs")).toBe(0);
  });
});

describe("rejectionReason", () => {
  it("explains every API-1 rejection code and falls back for unknown ones", () => {
    for (const code of [
      "UNKNOWN_REFERENCE",
      "TOTAL_MISMATCH",
      "INVALID_CASH",
      "VALIDATION_ERROR",
      "INVALID_ORDER",
    ])
      expect(rejectionReason(code)).not.toBe(rejectionReason("SOMETHING_NEW"));
    expect(rejectionReason("SOMETHING_NEW")).toBe("The server refused this order.");
  });
});

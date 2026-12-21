import { describe, expect, it } from "vitest";
import { addDays, fillDays, manilaStart, toManilaDate } from "@/lib/admin/dates";

// TEST-8 (pure part): Manila calendar days and zero-filled ranges. The SQL grouping is covered in
// tests/integration/admin.test.ts.
describe("dashboard date math", () => {
  it("uses the Asia/Manila calendar day (UTC+8) around midnight", () => {
    expect(toManilaDate(new Date("2026-12-20T15:59:59Z"))).toBe("2026-12-20"); // 23:59:59 Manila
    expect(toManilaDate(new Date("2026-12-20T16:00:00Z"))).toBe("2026-12-21"); // 00:00 Manila
  });

  it("starts a Manila day at 16:00 UTC the day before", () => {
    expect(manilaStart("2026-12-21").toISOString()).toBe("2026-12-20T16:00:00.000Z");
  });

  it("adds calendar days across month, year and leap-day boundaries", () => {
    expect(addDays("2026-12-31", 1)).toBe("2027-01-01");
    expect(addDays("2026-03-01", -1)).toBe("2026-02-28");
    expect(addDays("2028-03-01", -1)).toBe("2028-02-29");
    expect(addDays("2026-12-20", -6)).toBe("2026-12-14");
  });

  it("fills every day of the range with zeros, oldest first, ending today", () => {
    const days = fillDays("2026-12-20", 7, [
      { date: "2026-12-18", totalCentavos: 9800, orders: 2 },
      { date: "2026-12-01", totalCentavos: 1, orders: 1 }, // outside the range: ignored
    ]);
    expect(days).toHaveLength(7);
    expect(days[0]).toEqual({ date: "2026-12-14", totalCentavos: 0, orders: 0 });
    expect(days[4]).toEqual({ date: "2026-12-18", totalCentavos: 9800, orders: 2 });
    expect(days.at(-1)).toEqual({ date: "2026-12-20", totalCentavos: 0, orders: 0 });
    expect(fillDays("2026-12-20", 30, [])).toHaveLength(30);
    expect(fillDays("2026-12-20", 30, []).every((d) => d.totalCentavos === 0)).toBe(true);
  });
});

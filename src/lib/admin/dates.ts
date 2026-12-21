// Asia/Manila calendar helpers (ADR-6, FAIL-12). Pure, so admin client components can use them too.

const manilaDay = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Manila" });

/** Asia/Manila calendar date "YYYY-MM-DD" for an instant. */
export const toManilaDate = (instant: Date) => manilaDay.format(instant);

/** "2026-12-20" + n days, as a calendar date (no time zone involved). */
export function addDays(date: string, n: number): string {
  const day = new Date(`${date}T00:00:00Z`);
  day.setUTCDate(day.getUTCDate() + n);
  return day.toISOString().slice(0, 10);
}

/** Midnight in Manila (UTC+8, no DST) at the start of a calendar date. */
export const manilaStart = (date: string) => new Date(`${date}T00:00:00+08:00`);

export type DayTotal = { date: string; totalCentavos: number; orders: number };

/** The `days` calendar dates ending today, each with its total; days without sales are zero. */
export function fillDays(today: string, days: number, rows: DayTotal[]): DayTotal[] {
  const byDate = new Map(rows.map((r) => [r.date, r]));
  return Array.from({ length: days }, (_, i) => {
    const date = addDays(today, i - days + 1);
    return byDate.get(date) ?? { date, totalCentavos: 0, orders: 0 };
  });
}

/** "2026-12-20" -> "12/20/2026". */
export const formatMdy = (date: string) => {
  const [y, m, d] = date.split("-");
  return `${m}/${d}/${y}`;
};

/** 42 calendar dates (6 weeks, Sunday first) covering the month that holds `month` ("YYYY-MM-01"). */
export function monthGrid(month: string): string[] {
  const start = addDays(month, -new Date(`${month}T00:00:00Z`).getUTCDay());
  return Array.from({ length: 42 }, (_, i) => addDays(start, i));
}

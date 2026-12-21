// Display helpers for admin screens. Times show in Asia/Manila, the shop's time zone (ADR-6).

const qty = new Intl.NumberFormat("en-PH", { maximumFractionDigits: 3 });
export const formatQty = (n: number) => qty.format(n);

const dateTime = new Intl.DateTimeFormat("en-PH", {
  timeZone: "Asia/Manila",
  month: "short",
  day: "numeric",
  hour: "numeric",
  minute: "2-digit",
});
export const formatDateTime = (iso: string) => dateTime.format(new Date(iso));

const time = new Intl.DateTimeFormat("en-PH", {
  timeZone: "Asia/Manila",
  hour: "numeric",
  minute: "2-digit",
});
export const formatTime = (iso: string) => time.format(new Date(iso));

const day = new Intl.DateTimeFormat("en-PH", { timeZone: "UTC", month: "short", day: "numeric" });
/** "2026-12-20" -> "Dec 20" (calendar date, no shift). */
export const formatDay = (date: string) => day.format(new Date(`${date}T00:00:00Z`));

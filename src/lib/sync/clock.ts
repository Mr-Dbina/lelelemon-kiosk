// FAIL-12: a kiosk clock that is off files sales under the wrong Manila day. API-2's HTTP Date
// header gives server time without touching the response body.

export const CLOCK_DRIFT_LIMIT_MS = 5 * 60_000;

/** Server minus device time in ms, from an HTTP Date header; null when missing or unparseable. */
export function clockSkewMs(dateHeader: string | null, now = Date.now()): number | null {
  if (!dateHeader) return null;
  const server = Date.parse(dateHeader);
  return Number.isNaN(server) ? null : server - now;
}

/** True only for a known skew beyond 5 minutes either way. */
export const isClockDrifted = (skewMs: number | null | undefined) =>
  typeof skewMs === "number" && Math.abs(skewMs) > CLOCK_DRIFT_LIMIT_MS;

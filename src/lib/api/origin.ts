import { fail } from "./responses";

const SAFE_METHODS = new Set(["GET", "HEAD", "OPTIONS"]);

/**
 * SEC-7 CSRF check for state-changing admin requests, on top of SameSite=Lax cookies.
 * - Origin present: its host must equal the request host (x-forwarded-host, else Host, else the URL).
 * - Origin absent: Sec-Fetch-Site, when sent, must be same-origin or none (typed URL / non-page).
 * - Both absent: allowed. Browsers always send Origin on cross-origin POST/PATCH/DELETE, so this
 *   is only reached by non-browser clients, which cannot carry a victim's cookie. Referer is not used.
 * Returns a 403 FORBIDDEN_ORIGIN response, or null when the request may continue.
 */
export function rejectCrossOrigin(req: Request): Response | null {
  if (SAFE_METHODS.has(req.method.toUpperCase())) return null;
  const origin = req.headers.get("origin");
  if (origin !== null) {
    let host: string | null = null;
    try {
      host = new URL(origin).host; // "null" and other opaque origins throw
    } catch {}
    const expected =
      req.headers.get("x-forwarded-host")?.split(",")[0]?.trim() ||
      req.headers.get("host") ||
      new URL(req.url).host;
    if (host !== null && host === expected) return null;
  } else {
    const site = req.headers.get("sec-fetch-site");
    if (site === null || site === "same-origin" || site === "none") return null;
  }
  return fail(403, "FORBIDDEN_ORIGIN", "Request blocked. Reload the page and try again.");
}

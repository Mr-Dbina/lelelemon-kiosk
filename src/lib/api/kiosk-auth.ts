import { createHash, timingSafeEqual } from "node:crypto";
import { getEnv } from "@/lib/env";
import { logger } from "@/lib/logger";
import { fail } from "./responses";

// SEC-13 / FAIL-4. Both sides are hashed to 32 bytes first, so timingSafeEqual always compares
// equal-length buffers and the key length never shortens the comparison. The header is never logged.
const digest = (value: string) => createHash("sha256").update(value, "utf8").digest();

/** Returns an error response when the request lacks a valid `x-kiosk-key`, else null. */
export function requireKioskKey(req: Request): Response | null {
  let expected: string;
  try {
    expected = getEnv().KIOSK_API_KEY;
  } catch {
    logger.error("kiosk key check unavailable: server environment invalid");
    return fail(500, "INTERNAL_ERROR", "Something went wrong. Please try again.");
  }
  const given = req.headers.get("x-kiosk-key") ?? "";
  if (timingSafeEqual(digest(given), digest(expected))) return null;
  return fail(401, "INVALID_KIOSK_KEY", "Kiosk key not accepted.");
}

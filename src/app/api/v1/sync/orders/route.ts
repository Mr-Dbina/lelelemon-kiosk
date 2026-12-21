import { fail } from "@/lib/api/responses";
import { requireKioskKey } from "@/lib/api/kiosk-auth";
import { limitSync } from "@/lib/api/rate-limit";
import { logger } from "@/lib/logger";
import { pushOrders, pushSchema } from "@/lib/sync/server";

export const dynamic = "force-dynamic";

const MAX_BODY_BYTES = 1_000_000;

// API-1: idempotent order push. Body { orders: [...] } -> { accepted, duplicates, rejected }.
export async function POST(req: Request) {
  const denied = requireKioskKey(req) ?? limitSync(req);
  if (denied) return denied;

  if (Number(req.headers.get("content-length") ?? 0) > MAX_BODY_BYTES)
    return fail(400, "VALIDATION_ERROR", "Batch is too large.");
  const text = await req.text();
  if (Buffer.byteLength(text) > MAX_BODY_BYTES)
    return fail(400, "VALIDATION_ERROR", "Batch is too large.");
  let json: unknown = null;
  try {
    json = JSON.parse(text);
  } catch {
    // handled by the schema below
  }
  const body = pushSchema.safeParse(json);
  if (!body.success) return fail(400, "VALIDATION_ERROR", "Batch is malformed.");

  const started = Date.now();
  const result = await pushOrders(body.data.orders);
  // Counts only, never payloads.
  logger.info("sync orders", {
    route: "/api/v1/sync/orders",
    ms: Date.now() - started,
    accepted: result.accepted.length,
    duplicates: result.duplicates.length,
    rejected: result.rejected.length,
  });
  return Response.json(result, { headers: { "cache-control": "no-store" } });
}

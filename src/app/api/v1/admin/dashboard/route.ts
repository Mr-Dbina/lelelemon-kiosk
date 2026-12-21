import type { NextRequest } from "next/server";
import { fail, ok } from "@/lib/api/responses";
import { requireAdminApi } from "@/lib/auth";
import { getDashboard, RANGES, type Range } from "@/lib/admin/reporting";

export const dynamic = "force-dynamic";

// API-5: sales cards, daily series (zero-filled), top drinks, restock top 5, last sync.
export async function GET(req: NextRequest) {
  const user = await requireAdminApi(req);
  if (user instanceof Response) return user;
  const range = req.nextUrl.searchParams.get("range") ?? "7d";
  if (!(range in RANGES)) return fail(400, "VALIDATION_ERROR", "Range must be 7d or 30d.");
  return ok(await getDashboard(range as Range));
}

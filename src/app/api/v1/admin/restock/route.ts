import type { NextRequest } from "next/server";
import { ok } from "@/lib/api/responses";
import { requireAdminApi } from "@/lib/auth";
import { getRestock } from "@/lib/admin/inventory";

export const dynamic = "force-dynamic";

// API-6: every ingredient with stock, 7-day velocity and days remaining, most urgent first.
export async function GET(req: NextRequest) {
  const user = await requireAdminApi(req);
  if (user instanceof Response) return user;
  return ok(await getRestock());
}

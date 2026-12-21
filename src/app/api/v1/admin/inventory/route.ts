import type { NextRequest } from "next/server";
import { ok } from "@/lib/api/responses";
import { requireAdminApi } from "@/lib/auth";
import { getInventory } from "@/lib/admin/inventory";

export const dynamic = "force-dynamic";

// API-7: ingredients with stock (ledger sum), unit, threshold and status.
export async function GET(req: NextRequest) {
  const user = await requireAdminApi(req);
  if (user instanceof Response) return user;
  return ok(await getInventory());
}

import type { NextRequest } from "next/server";
import { ok } from "@/lib/api/responses";
import { requireAdminApi } from "@/lib/auth";
import { qrDataUrl } from "@/lib/admin/qr-url";
import { db } from "@/lib/db";

export const dynamic = "force-dynamic";

// API-11. The QR is returned to the signed-in admin for the SCR-11 preview (FAIL-14).
export async function GET(req: NextRequest) {
  const user = await requireAdminApi(req);
  if (user instanceof Response) return user;
  const s = await db.settings.findUniqueOrThrow({
    where: { id: 1 },
    select: { gcashQr: true, gcashQrMime: true },
  });
  return ok({
    username: user.username,
    gcashQr: qrDataUrl(s.gcashQr, s.gcashQrMime),
  });
}

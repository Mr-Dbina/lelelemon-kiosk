import type { NextRequest } from "next/server";
import { z } from "zod";
import { invalid, ok } from "@/lib/api/responses";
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
    select: { shopName: true, gcashQr: true, gcashQrMime: true },
  });
  return ok({
    username: user.username,
    shopName: s.shopName,
    gcashQr: qrDataUrl(s.gcashQr, s.gcashQrMime),
  });
}

const patchSchema = z.object({
  shopName: z
    .string("Enter a shop name.")
    .trim()
    .min(1, "Enter a shop name.")
    .max(120, "Use at most 120 characters."),
});

/** Shop name is sent to the kiosk in API-2 settings, so it bumps the catalog version. */
export async function PATCH(req: NextRequest) {
  const user = await requireAdminApi(req);
  if (user instanceof Response) return user;
  const body = patchSchema.safeParse(await req.json().catch(() => null));
  if (!body.success) return invalid(body.error);
  const s = await db.settings.update({
    where: { id: 1 },
    data: { shopName: body.data.shopName, catalogVersion: { increment: 1 } },
    select: { shopName: true, catalogVersion: true },
  });
  return ok({ shopName: s.shopName, version: s.catalogVersion });
}

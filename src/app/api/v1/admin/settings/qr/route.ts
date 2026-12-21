import type { NextRequest } from "next/server";
import { fail, ok } from "@/lib/api/responses";
import { requireAdminApi } from "@/lib/auth";
import { checkQr, QR_MAX_BYTES } from "@/lib/admin/qr";
import { qrDataUrl } from "@/lib/admin/qr-url";
import { db } from "@/lib/db";

export const dynamic = "force-dynamic";

// Room for multipart boundaries and headers around a 200 KB file.
const MAX_BODY = QR_MAX_BYTES + 16 * 1024;

// API-11 QR upload: multipart field "file". Nothing is written unless every check passes.
export async function POST(req: NextRequest) {
  const user = await requireAdminApi(req);
  if (user instanceof Response) return user;
  if (Number(req.headers.get("content-length") ?? 0) > MAX_BODY)
    return fail(400, "VALIDATION_ERROR", "Use an image of 200 KB or less.");

  const form = await req.formData().catch(() => null);
  const file = form?.get("file");
  if (!(file instanceof File)) return fail(400, "VALIDATION_ERROR", "Choose an image to upload.");
  const bytes = new Uint8Array(await file.arrayBuffer());
  const check = checkQr(file.type, bytes);
  if (!check.ok) return fail(400, "VALIDATION_ERROR", check.message);

  const s = await db.settings.update({
    where: { id: 1 },
    data: {
      gcashQr: Buffer.from(bytes),
      gcashQrMime: check.mime,
      catalogVersion: { increment: 1 },
    },
    select: { catalogVersion: true },
  });
  return ok({ version: s.catalogVersion, gcashQr: qrDataUrl(bytes, check.mime) });
}

export async function DELETE(req: NextRequest) {
  const user = await requireAdminApi(req);
  if (user instanceof Response) return user;
  const s = await db.settings.update({
    where: { id: 1 },
    data: { gcashQr: null, gcashQrMime: null, catalogVersion: { increment: 1 } },
    select: { catalogVersion: true },
  });
  return ok({ version: s.catalogVersion, gcashQr: null });
}

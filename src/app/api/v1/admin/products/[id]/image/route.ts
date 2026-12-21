import type { NextRequest } from "next/server";
import { z } from "zod";
import { fail, ok } from "@/lib/api/responses";
import { requireAdminApi } from "@/lib/auth";
import { bumpCatalogVersion } from "@/lib/admin/catalog-edit";
// Same checks as the GCash QR (SEC-10): PNG/JPEG/WebP only, 200 KB cap, magic bytes must match.
import { checkQr as checkImage, QR_MAX_BYTES as IMAGE_MAX_BYTES } from "@/lib/admin/qr";
import { qrDataUrl } from "@/lib/admin/qr-url";
import { db } from "@/lib/db";

export const dynamic = "force-dynamic";

const MAX_BODY = IMAGE_MAX_BYTES + 16 * 1024;
const NOT_FOUND = () => fail(404, "NOT_FOUND", "Product not found.");
const found = async (id: string) =>
  z.uuid().safeParse(id).success && (await db.product.count({ where: { id } })) > 0;

/** Product photo upload: multipart field "file". Stored in the DB and sent to the kiosk in API-2. */
export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const user = await requireAdminApi(req);
  if (user instanceof Response) return user;
  const { id } = await params;
  if (!(await found(id))) return NOT_FOUND();
  if (Number(req.headers.get("content-length") ?? 0) > MAX_BODY)
    return fail(400, "VALIDATION_ERROR", "Use an image of 200 KB or less.");

  const form = await req.formData().catch(() => null);
  const file = form?.get("file");
  if (!(file instanceof File)) return fail(400, "VALIDATION_ERROR", "Choose an image to upload.");
  const bytes = new Uint8Array(await file.arrayBuffer());
  const check = checkImage(file.type, bytes);
  if (!check.ok) return fail(400, "VALIDATION_ERROR", check.message);

  await db.$transaction(async (tx) => {
    await tx.product.update({
      where: { id },
      data: { image: Buffer.from(bytes), imageMime: check.mime },
    });
    await bumpCatalogVersion(tx);
  });
  return ok({ id, image: qrDataUrl(bytes, check.mime) });
}

export async function DELETE(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const user = await requireAdminApi(req);
  if (user instanceof Response) return user;
  const { id } = await params;
  if (!(await found(id))) return NOT_FOUND();
  await db.$transaction(async (tx) => {
    await tx.product.update({ where: { id }, data: { image: null, imageMime: null } });
    await bumpCatalogVersion(tx);
  });
  return ok({ id, image: null });
}

import type { NextRequest } from "next/server";
import { z } from "zod";
import { fail, invalid, ok } from "@/lib/api/responses";
import { requireAdminApi } from "@/lib/auth";
import { checkProduct, deleteProduct, productInputSchema, saveProduct } from "@/lib/admin/products";
import { db } from "@/lib/db";

export const dynamic = "force-dynamic";

const NOT_FOUND = () => fail(404, "NOT_FOUND", "Product not found.");
const exists = async (id: string) =>
  z.uuid().safeParse(id).success && (await db.product.count({ where: { id } })) > 0;

export async function PATCH(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const user = await requireAdminApi(req);
  if (user instanceof Response) return user;
  const { id } = await params;
  if (!(await exists(id))) return NOT_FOUND();
  const body = productInputSchema.safeParse(await req.json().catch(() => null));
  if (!body.success) return invalid(body.error);
  const problem = await checkProduct(body.data, id);
  if (problem) return fail(409, "CONFLICT", problem);
  return ok({ id: await saveProduct(body.data, id) });
}

export async function DELETE(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const user = await requireAdminApi(req);
  if (user instanceof Response) return user;
  const { id } = await params;
  if (!(await exists(id))) return NOT_FOUND();
  return ok({ id, ...(await deleteProduct(id)) });
}

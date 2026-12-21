import type { NextRequest } from "next/server";
import { fail, invalid, ok } from "@/lib/api/responses";
import { requireAdminApi } from "@/lib/auth";
import { checkProduct, getProducts, productInputSchema, saveProduct } from "@/lib/admin/products";

export const dynamic = "force-dynamic";

// Admin Products: list with sizes, prices, recipes and servings left; create.
export async function GET(req: NextRequest) {
  const user = await requireAdminApi(req);
  if (user instanceof Response) return user;
  return ok(await getProducts());
}

export async function POST(req: NextRequest) {
  const user = await requireAdminApi(req);
  if (user instanceof Response) return user;
  const body = productInputSchema.safeParse(await req.json().catch(() => null));
  if (!body.success) return invalid(body.error);
  const problem = await checkProduct(body.data);
  if (problem) return fail(409, "CONFLICT", problem);
  return ok({ id: await saveProduct(body.data) }, 201);
}

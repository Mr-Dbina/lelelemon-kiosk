import type { NextRequest } from "next/server";
import { z } from "zod";
import { fail, invalid, ok } from "@/lib/api/responses";
import { requireAdminApi } from "@/lib/auth";
import { db } from "@/lib/db";
import { MAX_CENTAVOS } from "@/lib/money";

export const dynamic = "force-dynamic";

// API-10 (US-10, FLOW-5). Orders keep their own price snapshots (FR-20), so edits never touch history.
export async function GET(req: NextRequest) {
  const user = await requireAdminApi(req);
  if (user instanceof Response) return user;
  const [series, addons, settings] = await Promise.all([
    db.series.findMany({
      where: { isActive: true },
      orderBy: { sortOrder: "asc" },
      select: {
        id: true,
        name: true,
        products: {
          where: { isActive: true },
          orderBy: { sortOrder: "asc" },
          select: {
            id: true,
            name: true,
            variants: {
              where: { isActive: true },
              orderBy: { size: "desc" }, // M before L
              select: { id: true, size: true, priceCentavos: true },
            },
          },
        },
      },
    }),
    db.addon.findMany({
      where: { isActive: true },
      orderBy: { sortOrder: "asc" },
      select: { id: true, name: true, priceCentavos: true },
    }),
    db.settings.findUniqueOrThrow({ where: { id: 1 }, select: { catalogVersion: true } }),
  ]);
  return ok({ series, addons, version: settings.catalogVersion });
}

const price = z.object({
  id: z.uuid(),
  priceCentavos: z
    .number("Enter a price.")
    .int("Use whole centavos.")
    .min(0, "Price cannot be negative.")
    .max(MAX_CENTAVOS, "Price is too high."),
});
const uniqueIds = (rows: { id: string }[]) => new Set(rows.map((r) => r.id)).size === rows.length;

const patchSchema = z
  .object({
    variants: z.array(price).max(500).refine(uniqueIds, "Each variant once.").default([]),
    addons: z.array(price).max(100).refine(uniqueIds, "Each add-on once.").default([]),
  })
  .refine((b) => b.variants.length + b.addons.length > 0, "No price changes to save.");

/** Saves all prices and bumps the catalog version in one transaction. */
export async function PATCH(req: NextRequest) {
  const user = await requireAdminApi(req);
  if (user instanceof Response) return user;
  const body = patchSchema.safeParse(await req.json().catch(() => null));
  if (!body.success) return invalid(body.error);
  const { variants, addons } = body.data;

  const [foundVariants, foundAddons] = await Promise.all([
    db.productVariant.count({ where: { id: { in: variants.map((v) => v.id) } } }),
    db.addon.count({ where: { id: { in: addons.map((a) => a.id) } } }),
  ]);
  if (foundVariants !== variants.length || foundAddons !== addons.length)
    return fail(400, "VALIDATION_ERROR", "Some prices belong to items that no longer exist.");

  const [settings] = await db.$transaction([
    db.settings.update({
      where: { id: 1 },
      data: { catalogVersion: { increment: 1 } },
      select: { catalogVersion: true },
    }),
    ...variants.map((v) =>
      db.productVariant.update({ where: { id: v.id }, data: { priceCentavos: v.priceCentavos } }),
    ),
    ...addons.map((a) =>
      db.addon.update({ where: { id: a.id }, data: { priceCentavos: a.priceCentavos } }),
    ),
  ]);
  return ok({ version: settings.catalogVersion });
}

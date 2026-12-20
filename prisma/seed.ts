// Repeatable reference seed (BLUEPRINT.md Doc 4 Section 10.1). Every write is an upsert on a
// natural key, so running `npx prisma db seed` twice creates no duplicates.
//
// RECIPE RULE (Doc 4 10.1), applied to all 48 variants:
//   - Every variant:  cup-m 1 pc (M) or cup-l 1 pc (L); lemonade-base 180 ml (M) or 250 ml (L).
//   - Lemon Soda:     flavor-<flavor> 30 ml (M) / 40 ml (L).
//   - Yakult Fusion:  yakult 1 bottle, plus flavor-<flavor> 30/40 ml for flavored drinks.
//                     Honey Lemon Yakult uses honey 30/40 ml instead of a flavor.
//                     Original Lemon Yakult has no extra flavor.
//   - Refreshers:     Honey Lemon -> honey 30/40; Orange Honey Lemon -> flavor-orange 20/25 and
//                     honey 20/25; Cucumber Lemonade -> cucumber 30/40; Calamansi Lemonade ->
//                     calamansi 30/40; Classic Sugar-Free -> nothing extra; Mixed Berry ->
//                     flavor-berry 30/40.
//   - Add-ons (not recipe rows): Nata de Coco -> 1 serving nata; Fruit Jelly -> 1 serving jelly.
// Prices: every variant M 4900 / L 5900 centavos; add-ons 1000 centavos.
// Existing prices are NOT overwritten on re-seed, so owner price edits survive.

import argon2 from "argon2";
import { PrismaClient } from "@prisma/client";

const prisma = new PrismaClient();

type Size = "M" | "L";
type Extra = Record<string, { M: number; L: number }>;

const SERIES = [
  { slug: "refreshers", name: "Refreshers", sortOrder: 1 },
  { slug: "lemon-soda", name: "Lemon Soda", sortOrder: 2 },
  { slug: "yakult-fusion", name: "Yakult Fusion", sortOrder: 3 },
] as const;

const INGREDIENTS = [
  ["cup-m", "Cup Medium (16 oz)", "pc", 100],
  ["cup-l", "Cup Large (22 oz)", "pc", 100],
  ["lemonade-base", "Lemonade Base", "ml", 5000],
  ["flavor-strawberry", "Strawberry Base", "ml", 1000],
  ["flavor-lychee", "Lychee Base", "ml", 1000],
  ["flavor-green-apple", "Green Apple Base", "ml", 1000],
  ["flavor-blueberry", "Blueberry Base", "ml", 1000],
  ["flavor-kiwi", "Kiwi Base", "ml", 1000],
  ["flavor-orange", "Orange Base", "ml", 1000],
  ["flavor-honey-peach", "Honey Peach Base", "ml", 1000],
  ["flavor-watermelon", "Watermelon Base", "ml", 1000],
  ["honey", "Honey", "ml", 1000],
  ["cucumber", "Cucumber Base", "ml", 1000],
  ["calamansi", "Calamansi Base", "ml", 1000],
  ["flavor-berry", "Mixed Berry Base", "ml", 1000],
  ["yakult", "Yakult Bottle", "bottle", 50],
  ["nata", "Nata de Coco", "serving", 100],
  ["jelly", "Fruit Jelly", "serving", 100],
] as const;

const ADDONS = [
  { slug: "nata", name: "Nata de Coco", ingredient: "nata", sortOrder: 1 },
  { slug: "jelly", name: "Fruit Jelly", ingredient: "jelly", sortOrder: 2 },
] as const;

const PRICE: Record<Size, number> = { M: 4900, L: 5900 };
const STANDARD = { M: 30, L: 40 };
const HALF = { M: 20, L: 25 };

const SODA_FLAVORS = [
  ["Strawberry", "strawberry"],
  ["Lychee", "lychee"],
  ["Green Apple", "green-apple"],
  ["Blueberry", "blueberry"],
  ["Kiwi", "kiwi"],
  ["Orange", "orange"],
  ["Honey Peach", "honey-peach"],
  ["Watermelon", "watermelon"],
] as const;

/** 24 products in menu order, each with the ingredients it adds on top of cup + lemonade base. */
const PRODUCTS: { series: string; slug: string; name: string; extra: Extra }[] = [
  { series: "refreshers", slug: "honey-lemon", name: "Honey Lemon", extra: { honey: STANDARD } },
  {
    series: "refreshers",
    slug: "orange-honey-lemon",
    name: "Orange Honey Lemon",
    extra: { "flavor-orange": HALF, honey: HALF },
  },
  {
    series: "refreshers",
    slug: "cucumber-lemonade",
    name: "Cucumber Lemonade",
    extra: { cucumber: STANDARD },
  },
  {
    series: "refreshers",
    slug: "calamansi-lemonade",
    name: "Calamansi Lemonade",
    extra: { calamansi: STANDARD },
  },
  {
    series: "refreshers",
    slug: "classic-sugar-free-lemonade",
    name: "Classic Sugar-Free Lemonade",
    extra: {},
  },
  {
    series: "refreshers",
    slug: "mixed-berry-lemonade",
    name: "Mixed Berry Lemonade",
    extra: { "flavor-berry": STANDARD },
  },
  ...SODA_FLAVORS.map(([name, key]) => ({
    series: "lemon-soda",
    slug: `lemon-soda-${key}`,
    name,
    extra: { [`flavor-${key}`]: STANDARD },
  })),
  {
    series: "yakult-fusion",
    slug: "original-lemon-yakult",
    name: "Original Lemon Yakult",
    extra: {},
  },
  {
    series: "yakult-fusion",
    slug: "honey-lemon-yakult",
    name: "Honey Lemon Yakult",
    extra: { honey: STANDARD },
  },
  ...SODA_FLAVORS.map(([name, key]) => ({
    series: "yakult-fusion",
    slug: `${key}-yakult`,
    name: `${name} Yakult`,
    extra: { [`flavor-${key}`]: STANDARD },
  })),
];

function recipeFor(series: string, extra: Extra, size: Size): Record<string, number> {
  const rows: Record<string, number> = {
    [size === "M" ? "cup-m" : "cup-l"]: 1,
    "lemonade-base": size === "M" ? 180 : 250,
  };
  if (series === "yakult-fusion") rows.yakult = 1;
  for (const [slug, qty] of Object.entries(extra)) rows[slug] = qty[size];
  return rows;
}

async function seedCatalog() {
  const seriesId: Record<string, string> = {};
  for (const s of SERIES) {
    const row = await prisma.series.upsert({
      where: { slug: s.slug },
      create: s,
      update: { name: s.name, sortOrder: s.sortOrder },
    });
    seriesId[s.slug] = row.id;
  }

  const ingredientId: Record<string, string> = {};
  for (const [i, [slug, name, unit, lowThreshold]] of INGREDIENTS.entries()) {
    const data = { name, unit, lowThreshold, sortOrder: i + 1 };
    const row = await prisma.ingredient.upsert({
      where: { slug },
      create: { slug, ...data },
      update: data,
    });
    ingredientId[slug] = row.id;
  }

  for (const a of ADDONS) {
    const data = {
      name: a.name,
      ingredientId: ingredientId[a.ingredient]!,
      sortOrder: a.sortOrder,
    };
    await prisma.addon.upsert({
      where: { slug: a.slug },
      create: { slug: a.slug, priceCentavos: 1000, qtyPerAddon: 1, ...data },
      update: data,
    });
  }

  for (const [i, p] of PRODUCTS.entries()) {
    const data = { name: p.name, seriesId: seriesId[p.series]!, sortOrder: i + 1 };
    const product = await prisma.product.upsert({
      where: { slug: p.slug },
      create: { slug: p.slug, ...data },
      update: data,
    });
    for (const size of ["M", "L"] as const) {
      const variant = await prisma.productVariant.upsert({
        where: { productId_size: { productId: product.id, size } },
        create: { productId: product.id, size, priceCentavos: PRICE[size] },
        update: {},
      });
      for (const [slug, qty] of Object.entries(recipeFor(p.series, p.extra, size))) {
        const key = { variantId: variant.id, ingredientId: ingredientId[slug]! };
        await prisma.recipe.upsert({
          where: { variantId_ingredientId: key },
          create: { ...key, qty },
          update: { qty },
        });
      }
    }
  }

  await prisma.settings.upsert({ where: { id: 1 }, create: { id: 1 }, update: {} });
}

async function seedAdmin() {
  const username = (process.env.ADMIN_USERNAME || "admin").toLowerCase();
  // No password in code (Doc 5 Phase 2); the documented local default 12345678 goes in .env.local.
  const password = process.env.ADMIN_PASSWORD;
  if (!password) throw new Error("ADMIN_PASSWORD is not set.");
  if (process.env.NODE_ENV === "production" && password === "12345678") {
    throw new Error("Refusing to seed admin in production with the default ADMIN_PASSWORD.");
  }

  const existing = await prisma.user.findFirst({
    where: { username: { equals: username, mode: "insensitive" } },
  });
  if (existing && process.env.FORCE_RESET_ADMIN !== "true") {
    console.log(
      `Admin "${username}" exists; left unchanged (set FORCE_RESET_ADMIN=true to reset).`,
    );
    return;
  }

  const passwordHash = await argon2.hash(password, { type: argon2.argon2id });
  const data = {
    username,
    passwordHash,
    mustChangePassword: true,
    failedAttempts: 0,
    lockedUntil: null,
  };
  if (existing) await prisma.user.update({ where: { id: existing.id }, data });
  else await prisma.user.create({ data });
  console.log(
    `Admin "${username}" ${existing ? "reset" : "created"}; password change required on first login.`,
  );
}

async function main() {
  await seedCatalog();
  await seedAdmin();
}

main()
  .catch((error: unknown) => {
    console.error(error instanceof Error ? error.message : error);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());

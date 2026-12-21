import { existsSync } from "node:fs";
import { randomUUID } from "node:crypto";
import { expect, test, type Page } from "@playwright/test";
import { PrismaClient } from "@prisma/client";
import argon2 from "argon2";
import { addDrink, card, connectKiosk } from "./helpers";

// FLOW-2 (GCash) + FLOW-4 + FLOW-5 + void (US-12) end to end against the real database and the real API-1 / API-2
// (no mocks). Signs in as a throwaway authtest-* admin, never the seeded one. afterAll deletes the
// user, its movements and the synced order, and restores the edited price and the settings row.
if (!process.env.DATABASE_URL && existsSync(".env.local")) process.loadEnvFile(".env.local");
const KIOSK_KEY = process.env.KIOSK_API_KEY ?? "";

const DRINK = "Classic Sugar-Free Lemonade";
const PASSWORD = "correct-horse-1";
// 1x1 PNG
const PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
  "base64",
);

test.describe("admin (Phase 6, real database)", () => {
  test.skip(!process.env.DATABASE_URL || !KIOSK_KEY, "needs DATABASE_URL and KIOSK_API_KEY");
  test.describe.configure({ mode: "serial", timeout: 180_000 });

  const db = new PrismaClient();
  const username = `authtest-e2e-${randomUUID().slice(0, 8)}`;
  const startedAt = new Date();
  let userId = "";
  let variant: {
    id: string;
    price: number;
    updatedAt: Date;
    recipe: { ingredientId: string; name: string }[];
  };
  /** True when stock can't make the drink at the start (a fresh DB); preview may already hold stock. */
  let soldOutAtStart = true;
  let settings: {
    gcash_qr: Uint8Array | null;
    gcash_qr_mime: string | null;
    catalog_version: number;
    updated_at: Date;
  };

  test.beforeAll(async () => {
    const user = await db.user.create({
      data: {
        username,
        passwordHash: await argon2.hash(PASSWORD, { type: argon2.argon2id }),
        mustChangePassword: false,
      },
    });
    userId = user.id;
    const v = await db.productVariant.findFirstOrThrow({
      where: { size: "M", product: { name: DRINK } },
      include: { recipes: { include: { ingredient: true } } },
    });
    variant = {
      id: v.id,
      price: v.priceCentavos,
      updatedAt: v.updatedAt,
      recipe: v.recipes.map((r) => ({ ingredientId: r.ingredientId, name: r.ingredient.name })),
    };
    const stock = await db.stockMovement.groupBy({
      by: ["ingredientId"],
      where: { ingredientId: { in: v.recipes.map((r) => r.ingredientId) } },
      _sum: { qtyDelta: true },
    });
    const onHand = (id: string) =>
      stock.find((s) => s.ingredientId === id)?._sum.qtyDelta?.toNumber() ?? 0;
    soldOutAtStart = v.recipes.some((r) => onHand(r.ingredientId) < r.qty.toNumber());
    settings = (
      await db.$queryRaw<(typeof settings)[]>`
        SELECT gcash_qr, gcash_qr_mime, catalog_version, updated_at FROM settings WHERE id = 1`
    )[0]!;
  });

  test.afterAll(async () => {
    const orders = await db.order.findMany({
      where: { syncedAt: { gte: startedAt } },
      select: { id: true },
    });
    const ids = orders.map((o) => o.id);
    await db.$transaction([
      db.stockMovement.deleteMany({ where: { OR: [{ orderId: { in: ids } }, { userId }] } }),
      db.orderItemAddon.deleteMany({ where: { orderItem: { orderId: { in: ids } } } }),
      db.orderItem.deleteMany({ where: { orderId: { in: ids } } }),
      db.order.deleteMany({ where: { id: { in: ids } } }),
      db.user.deleteMany({ where: { id: userId } }),
    ]);
    if (variant)
      await db.$executeRaw`UPDATE product_variants SET price_centavos = ${variant.price}, updated_at = ${variant.updatedAt} WHERE id = ${variant.id}::uuid`;
    if (settings)
      await db.$executeRaw`UPDATE settings SET gcash_qr = ${settings.gcash_qr},
        gcash_qr_mime = ${settings.gcash_qr_mime}, catalog_version = ${settings.catalog_version}, updated_at = ${settings.updated_at} WHERE id = 1`;
    await db.$disconnect();
  });

  async function signIn(page: Page) {
    await page.goto("/admin");
    await expect(page).toHaveURL(/\/admin\/login/);
    await page.getByLabel("Username").fill(username);
    const password = page.getByLabel("Password", { exact: true });
    await password.fill(PASSWORD);
    // Ported login: show/hide toggle flips the field type.
    await page.getByRole("button", { name: "Show password" }).click();
    await expect(password).toHaveAttribute("type", "text");
    await page.getByRole("button", { name: "Hide password" }).click();
    await expect(password).toHaveAttribute("type", "password");
    await page.getByRole("button", { name: "Sign in" }).click();
    await expect(page.getByRole("heading", { name: "Dashboard", level: 1 })).toBeVisible();
  }

  test("restock, price, QR, kiosk order, void", async ({ browser, page }) => {
    const kioskContext = await browser.newContext();
    const kiosk = await kioskContext.newPage();
    const drinkCard = () => card(kiosk, DRINK);

    // Signed out: admin redirects to login; then the dashboard loads real figures.
    await signIn(page);
    await expect(page.getByRole("heading", { name: "Sales today" })).toBeVisible();
    await expect(page.getByText(/Last kiosk sync:/)).toBeVisible();

    // On an empty baseline the kiosk shows the drink as not available.
    await connectKiosk(kiosk, KIOSK_KEY);
    if (soldOutAtStart) await expect(drinkCard()).toContainText("Not available");

    // FLOW-4: stock in the first ingredient through the dialog, the rest through API-8.
    await page.getByRole("link", { name: "Inventory" }).first().click();
    const [first, ...rest] = variant.recipe;
    const row = page
      .getByRole("row")
      .filter({ has: page.getByRole("cell", { name: first!.name, exact: true }) });
    await row.getByRole("button", { name: "Stock in" }).click();
    const dialog = page.getByRole("dialog");
    await dialog.getByLabel("Amount received").fill("0");
    await dialog.getByRole("button", { name: "Save stock in" }).click();
    await expect(dialog.getByText("Enter an amount other than 0.")).toBeVisible();
    await dialog.getByLabel("Amount received").fill("1000");
    await dialog.getByLabel("Note (optional)").fill("E2E delivery");
    await dialog.getByRole("button", { name: "Save stock in" }).click();
    await expect(page.getByRole("status").filter({ hasText: "Stock updated" })).toBeVisible();
    await expect(row.getByText("Full")).toBeVisible();
    await expect(page.getByRole("table", { name: "Stock movements" })).toContainText(
      "E2E delivery",
    );
    for (const r of rest) {
      const res = await page.request.post("/api/v1/admin/inventory/movements", {
        data: { ingredientId: r.ingredientId, qtyDelta: 1000, reason: "stock_in" },
      });
      expect(res.status()).toBe(201);
    }

    // Kiosk pulls the new stock on launch: the drink is available.
    await kiosk.reload();
    await expect(drinkCard()).not.toContainText("Not available");

    // FLOW-5: edit the Medium price.
    await page.getByRole("link", { name: "Prices" }).first().click();
    const price = page.getByLabel(`${DRINK} Medium price`);
    // Numbers only: letters and a third decimal are dropped as typed.
    await price.fill("4x9.999");
    await expect(price).toHaveValue("49.99");
    await price.fill("55");
    await expect(page.getByText("1 unsaved change")).toBeVisible();
    await page.getByRole("button", { name: "Save changes" }).click();
    await expect(page.getByText("Prices updated. Kiosk will get them on next sync.")).toBeVisible();

    // GCash QR: an SVG is refused, a PNG is stored and previewed.
    await page.getByRole("link", { name: "Settings" }).first().click();
    const file = page.getByLabel("GCash QR image");
    await file.setInputFiles({
      name: "qr.svg",
      mimeType: "image/svg+xml",
      buffer: Buffer.from("<svg/>"),
    });
    await expect(
      page.getByRole("alert").filter({ hasText: "Use a PNG, JPEG or WebP image." }),
    ).toBeVisible();
    await file.setInputFiles({ name: "qr.png", mimeType: "image/png", buffer: PNG });
    await expect(page.getByRole("img", { name: "Current GCash QR code" })).toBeVisible();

    // Kiosk picks up price and QR, and sells one GCash order that syncs to the server.
    await kiosk.reload();
    await expect(drinkCard()).toContainText("₱55.00");
    await addDrink(kiosk, DRINK, "Medium");
    await kiosk.getByRole("button", { name: /^Charge/ }).click();
    await kiosk.getByRole("button", { name: "GCash", exact: true }).click();
    await expect(kiosk.getByRole("img", { name: "GCash QR code for payment" })).toBeVisible();
    await kiosk.getByRole("button", { name: "Payment received" }).click();
    await expect(kiosk.getByText(/Order #\d+ saved/)).toBeVisible();
    await expect
      .poll(() => db.order.count({ where: { syncedAt: { gte: startedAt } } }), { timeout: 30_000 })
      .toBe(1);
    const order = await db.order.findFirstOrThrow({ where: { syncedAt: { gte: startedAt } } });
    expect(order.totalCentavos).toBe(5500);

    // FLOW-6: the order shows in Orders with its snapshot; void it once.
    await page.getByRole("link", { name: "Orders" }).first().click();
    const orderRow = page.getByRole("row").filter({ hasText: `#${order.orderNo}` });
    await expect(orderRow).toContainText("₱55.00");
    await orderRow.getByRole("button", { name: `View order #${order.orderNo}` }).click();
    await page.getByRole("dialog").getByRole("button", { name: "Void order" }).click();
    const confirm = page.getByRole("dialog", { name: "Void order" });
    await expect(confirm).toContainText(`Void order #${order.orderNo}? Stock will be returned`);
    await confirm.getByLabel("Reason").fill("E2E test order");
    await confirm.getByRole("button", { name: "Void order" }).click();
    await expect(orderRow.getByText("Voided")).toBeVisible();
    expect((await db.order.findUniqueOrThrow({ where: { id: order.id } })).status).toBe("VOIDED");

    // Dashboard excludes the voided sale.
    await page.getByRole("link", { name: "Dashboard" }).first().click();
    await expect(page.getByRole("heading", { name: "Sales today" })).toBeVisible();

    // Sign out ends the session.
    await page.getByRole("button", { name: "Sign out" }).click();
    await expect(page).toHaveURL(/\/admin\/login/);
    await kioskContext.close();
  });

  test("Phase 7: CSP-clean admin, phone drawer focus trap, reachable View at 390 px", async ({
    page,
  }) => {
    const errors: string[] = [];
    page.on("console", (m) => m.type() === "error" && errors.push(`console: ${m.text()}`));
    page.on("pageerror", (e) => errors.push(`pageerror: ${e.message}`));
    await page.exposeFunction("__cspViolation", (v: string) => errors.push(`csp: ${v}`));
    await page.addInitScript(() =>
      document.addEventListener("securitypolicyviolation", (e) =>
        (window as unknown as { __cspViolation: (v: string) => void }).__cspViolation(
          `${e.violatedDirective} ${e.blockedURI}`,
        ),
      ),
    );

    // Dashboard (Recharts) and Settings (QR data URL from the first test) under the CSP. The first
    // test's price, QR and void calls already prove same-origin browser mutations pass SEC-7.
    // One paid sale through the real API-1 so the dashboard draws its Recharts chart (the first
    // test voided its order). afterAll deletes it with the other orders synced in this run.
    const id = randomUUID();
    const push = await page.request.post("/api/v1/sync/orders", {
      headers: { "x-kiosk-key": KIOSK_KEY },
      data: {
        orders: [
          {
            id,
            createdAtClient: new Date().toISOString(),
            paymentMethod: "GCASH",
            totalCentavos: 5500,
            cashReceivedCentavos: null,
            changeCentavos: null,
            items: [
              {
                id: randomUUID(),
                variantId: variant.id,
                qty: 1,
                unitPriceCentavos: 5500,
                addonIds: [],
              },
            ],
            movements: [],
          },
        ],
      },
    });
    expect(await push.json()).toEqual({ accepted: [id], duplicates: [], rejected: [] });

    await signIn(page);
    await expect(page.locator(".recharts-wrapper")).toBeVisible();
    const settingsRes = await page.goto("/admin/settings");
    expect(settingsRes!.headers()["content-security-policy"]).toContain("img-src 'self' data:");
    const qr = page.getByRole("img", { name: "Current GCash QR code" });
    await expect(qr).toBeVisible();
    expect(await qr.evaluate((img: HTMLImageElement) => img.naturalWidth)).toBeGreaterThan(0);

    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto("/admin/orders");
    const view = page.getByRole("button", { name: /^View order #/ }).first();
    await expect(view).toBeInViewport({ ratio: 1 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
      390,
    );

    // Drawer: focus moves in, Tab and Shift+Tab wrap, Escape and backdrop close, focus returns.
    const trigger = page.getByRole("banner").getByRole("button", { name: "Open menu" });
    const drawer = page.getByRole("complementary", { name: "Admin" });
    await trigger.click();
    const close = drawer.getByRole("button", { name: "Close menu" });
    const signOut = drawer.getByRole("button", { name: "Sign out" });
    await expect(close).toBeFocused();
    await page.keyboard.press("Shift+Tab");
    await expect(signOut).toBeFocused();
    await page.keyboard.press("Tab");
    await expect(close).toBeFocused();
    for (let i = 0; i < 12; i++) {
      await page.keyboard.press("Tab");
      expect(await drawer.evaluate((d) => d.contains(document.activeElement))).toBe(true);
    }
    await page.keyboard.press("Escape");
    await expect(close).toBeHidden();
    await expect(trigger).toBeFocused();

    await trigger.click();
    await expect(close).toBeFocused();
    await page.mouse.click(380, 400); // backdrop, right of the 80% drawer
    await expect(close).toBeHidden();
    await expect(trigger).toBeFocused();

    expect(errors).toEqual([]);
  });
});

test("root redirects to the kiosk", async ({ page }) => {
  await page.goto("/");
  await expect(page).toHaveURL(/\/kiosk$/);
});

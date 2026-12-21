import { expect, test, type BrowserContext, type Page } from "@playwright/test";
import { apiCatalog } from "../fixtures/catalog";
import { addDrink, connectKiosk, idbCount, KEY, key, mockCatalog } from "./helpers";

// Phase 7 kiosk checks: CSP with the GCash QR, rejected-order review, FAIL-12 clock banner and the
// 390 px cash readout. API-1 / API-2 are mocked by exact path (helpers.ts), so no database is needed.

const QR =
  "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==";
const DRINK = "Classic Sugar-Free Lemonade";

/** Collects console errors, page errors and CSP violations for the page's whole life. */
async function watchErrors(page: Page) {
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
  return errors;
}

/** API-1 that rejects every order with TOTAL_MISMATCH. */
async function rejectOrders(context: BrowserContext) {
  await context.route(
    (url) => url.pathname === "/api/v1/sync/orders",
    async (route) => {
      if (route.request().headers()["x-kiosk-key"] !== KEY) return route.fulfill({ status: 401 });
      const { orders } = JSON.parse(route.request().postData() ?? "{}") as {
        orders: { id: string }[];
      };
      return route.fulfill({
        json: {
          accepted: [],
          duplicates: [],
          rejected: orders.map((o) => ({
            id: o.id,
            code: "TOTAL_MISMATCH",
            message: "Order total does not match its items.",
          })),
        },
      });
    },
  );
}

async function openStaffMenu(page: Page) {
  await page.getByTestId("wordmark").dispatchEvent("pointerdown");
  return page.getByRole("dialog", { name: "Staff menu" });
}

test("CSP and security headers are set; the GCash QR renders with no CSP or console errors", async ({
  page,
  context,
}) => {
  const errors = await watchErrors(page);
  await mockCatalog(context, { ...apiCatalog, settings: { ...apiCatalog.settings, gcashQr: QR } });
  const res = await page.goto("/kiosk");
  const headers = res!.headers();
  expect(headers["content-security-policy"]).toContain("default-src 'self'");
  expect(headers["content-security-policy"]).toContain("img-src 'self' data:");
  expect(headers["content-security-policy"]).toContain("frame-ancestors 'none'");
  expect(headers["x-content-type-options"]).toBe("nosniff");
  expect(headers["x-frame-options"]).toBe("DENY");

  await page.getByLabel("Kiosk key").fill(KEY);
  await page.getByRole("button", { name: "Connect" }).click();
  await addDrink(page, DRINK, "Medium");
  await page.getByRole("button", { name: /^Charge/ }).click();
  await page.getByRole("button", { name: "GCash", exact: true }).click();
  const qr = page.getByRole("img", { name: "GCash QR code for payment" });
  await expect(qr).toBeVisible();
  expect(await qr.evaluate((img: HTMLImageElement) => img.naturalWidth)).toBeGreaterThan(0);
  // Let the service worker finish installing under the CSP too.
  await page.evaluate(() => navigator.serviceWorker?.ready);
  expect(errors).toEqual([]);
});

test("staff can review a rejected order offline; it stays on the device", async ({
  page,
  context,
}) => {
  await mockCatalog(context);
  await rejectOrders(context);
  await connectKiosk(page);
  await addDrink(page, DRINK, "Medium", ["Nata de Coco"]);
  await page.getByRole("button", { name: /^Charge/ }).click();
  await page.getByRole("button", { name: "Cash", exact: true }).click();
  await page.getByRole("button", { name: "₱100", exact: true }).click();
  await page.getByRole("button", { name: "Complete order" }).click();
  await page.getByRole("button", { name: "New order" }).click();
  await expect(page.getByTestId("sync-notice")).toHaveText("Sync paused — 1 order needs review");

  await context.setOffline(true);
  await (
    await openStaffMenu(page)
  )
    .getByRole("button", { name: "Review rejected orders (1)" })
    .click();
  const review = page.getByRole("dialog", { name: "Rejected orders" });
  const row = review.getByRole("list", { name: "Rejected orders" }).getByRole("listitem").first();
  await expect(row).toContainText("Order #1");
  await expect(row).toContainText("The order total did not match its item prices.");
  await expect(row).toContainText("Order total does not match its items.");
  await expect(row).toContainText("TOTAL_MISMATCH");
  await expect(row).toContainText(`1× ${DRINK} Medium · + Nata de Coco`);
  await expect(row).toContainText("Cash");
  await expect(row).toContainText("₱100.00");
  await expect(row).toContainText("₱49.00");
  // Read-only: nothing to delete or resend.
  await expect(review.getByRole("button", { name: /delete|discard|remove|retry/i })).toHaveCount(0);
  await review.getByRole("button", { name: "Close" }).click();
  expect(await idbCount(page, "outbox")).toBe(1);
});

test("FAIL-12: a clock over 5 minutes off shows a calm banner that clears when back in tolerance", async ({
  page,
  context,
}) => {
  const api = await mockCatalog(context);
  api.date = new Date(Date.now() + 20 * 60_000).toUTCString();
  await connectKiosk(page);
  // The key is stored on connect; the first background sync reads the header.
  const banner = page.getByTestId("clock-drift");
  await expect(banner).toHaveText(/clock is about 20 minutes behind/);
  // Non-blocking: selling still works.
  await addDrink(page, DRINK, "Medium");
  await expect(page.getByRole("button", { name: /^Charge/ })).toBeEnabled();

  // Offline hides it rather than guessing.
  await context.setOffline(true);
  await expect(banner).toBeHidden();
  await context.setOffline(false);
  await expect(banner).toBeVisible();

  api.date = new Date().toUTCString();
  const menu = await openStaffMenu(page);
  await menu.getByRole("button", { name: "Sync now" }).click();
  await expect(menu.getByRole("status")).toHaveText("Menu is up to date");
  await expect(banner).toBeHidden();
});

test("390 px cash: live change stays on screen while tapping the bottom keypad row", async ({
  page,
  context,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await mockCatalog(context);
  await connectKiosk(page);
  await addDrink(page, DRINK, "Medium");
  await page.getByRole("button", { name: /View order$/ }).click();
  await page
    .getByRole("dialog")
    .getByRole("button", { name: /^Charge/ })
    .click();
  await page.getByRole("button", { name: "Cash", exact: true }).click();

  const readout = page.getByTestId("cash-readout");
  await key(page, "5").click();
  await expect(page.getByTestId("short")).toHaveText("₱34.00");
  // "0" and delete sit on the bottom row; tapping them scrolls the keypad up under the readout.
  await key(page, "0").click();
  await expect(readout).toBeInViewport({ ratio: 1 });
  await expect(page.getByTestId("change")).toHaveText("₱11.00");
  await key(page, "0").click();
  await expect(readout).toBeInViewport({ ratio: 1 });
  await expect(page.getByTestId("change")).toHaveText("₱461.00");
  await page.getByRole("button", { name: "Delete last digit" }).click();
  await expect(readout).toBeInViewport({ ratio: 1 });
  await expect(page.getByTestId("change")).toHaveText("₱11.00");
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
});

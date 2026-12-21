import type { BrowserContext, Page } from "@playwright/test";
import { apiCatalog } from "../fixtures/catalog";

export const KEY = "e2e-kiosk-key-0123456789";

export type CatalogBody = typeof apiCatalog;

/**
 * Mocks API-2. Context-level so requests passed through the service worker are
 * intercepted too. Returns a handle to switch the response mid-test.
 */
export async function mockCatalog(context: BrowserContext, body: CatalogBody = apiCatalog) {
  const state = {
    mode: "ok" as "ok" | "unauthorized" | "offline",
    body,
    /** HTTP Date header for 200s (FAIL-12 clock check); none when unset, like the default mock. */
    date: undefined as string | undefined,
  };
  // Exact pathname: a glob would also catch the precached /_next/static/chunks/app/api/v1/sync/catalog/route-*.js.
  await context.route(
    (url) => url.pathname === "/api/v1/sync/catalog",
    async (route) => {
      if (state.mode === "offline") return route.abort("internetdisconnected");
      const key = route.request().headers()["x-kiosk-key"];
      if (state.mode === "unauthorized" || key !== KEY)
        return route.fulfill({
          status: 401,
          json: { success: false, data: null, error: { code: "INVALID_KIOSK_KEY", message: "" } },
        });
      const version = new URL(route.request().url()).searchParams.get("version");
      return route.fulfill({
        headers: state.date ? { date: state.date } : {},
        json:
          version === String(state.body.version)
            ? { version: state.body.version, changed: false, stock: state.body.stock }
            : state.body,
      });
    },
  );
  return state;
}

export async function connectKiosk(page: Page, key = KEY) {
  await page.goto("/kiosk");
  await page.getByLabel("Kiosk key").fill(key);
  await page.getByRole("button", { name: "Connect" }).click();
}

/** Raw IndexedDB count, independent of app code. */
export function idbCount(page: Page, store: "outbox" | "cart" | "localMovements") {
  return page.evaluate(
    (name) =>
      new Promise<number>((resolve, reject) => {
        const open = indexedDB.open("lelelemon-kiosk");
        open.onerror = () => reject(open.error);
        open.onsuccess = () => {
          const req = open.result.transaction(name).objectStore(name).count();
          req.onsuccess = () => {
            resolve(req.result);
            open.result.close();
          };
        };
      }),
    store,
  );
}

export const card = (page: Page, name: string) =>
  page.getByRole("list", { name: "Drinks" }).getByRole("button", { name: new RegExp(`^${name}`) });

/** Opens the drink sheet, picks a size and add-ons, adds to cart. */
export async function addDrink(
  page: Page,
  name: string,
  size: "Medium" | "Large",
  addons: string[] = [],
) {
  await card(page, name).click();
  const sheet = page.getByRole("dialog");
  await sheet.getByRole("button", { name: new RegExp(`^${size}`) }).click();
  for (const a of addons) await sheet.getByRole("button", { name: new RegExp(`^${a}`) }).click();
  await sheet.getByRole("button", { name: /^Add/ }).click();
  await sheet.waitFor({ state: "hidden" });
}

export const key = (page: Page, digits: string) =>
  page
    .getByRole("group", { name: "Cash keypad" })
    .getByRole("button", { name: digits, exact: true });

import { expect, test, type BrowserContext, type Page } from "@playwright/test";
import { addDrink, connectKiosk, idbCount, KEY, mockCatalog } from "./helpers";

// TEST-11 (full): offline orders flush automatically when the network returns. API-1 is mocked with an
// idempotent in-memory server (dedupe by order id), like API-2 in helpers.ts: no database needed.

type Mode = "ok" | "drop-after-commit" | "unauthorized" | "reject" | "error";

async function mockOrders(context: BrowserContext) {
  const state = {
    mode: "ok" as Mode,
    stored: new Map<string, unknown>(),
    posts: 0,
    sawLocalNo: false,
  };
  await context.route(
    (url) => url.pathname === "/api/v1/sync/orders",
    async (route) => {
      state.posts++;
      const body = route.request().postData() ?? "";
      if (body.includes("localNo")) state.sawLocalNo = true;
      if (state.mode === "unauthorized" || route.request().headers()["x-kiosk-key"] !== KEY)
        return route.fulfill({
          status: 401,
          json: { success: false, data: null, error: { code: "INVALID_KIOSK_KEY", message: "" } },
        });
      if (state.mode === "error") return route.fulfill({ status: 503, body: "" });
      const { orders } = JSON.parse(body) as { orders: { id: string }[] };
      if (state.mode === "reject")
        return route.fulfill({
          json: {
            accepted: [],
            duplicates: [],
            rejected: orders.map((o) => ({ id: o.id, code: "TOTAL_MISMATCH", message: "x" })),
          },
        });
      const accepted: string[] = [];
      const duplicates: string[] = [];
      for (const o of orders) {
        if (state.stored.has(o.id)) duplicates.push(o.id);
        else {
          state.stored.set(o.id, o);
          accepted.push(o.id);
        }
      }
      // Server committed, then the response is lost: the kiosk must retry and get duplicates.
      if (state.mode === "drop-after-commit") {
        state.mode = "ok";
        return route.abort("connectionreset");
      }
      return route.fulfill({ json: { accepted, duplicates, rejected: [] } });
    },
  );
  return state;
}

const pill = (page: Page) => page.getByTestId("sync-pill");

async function sellOne(page: Page) {
  await addDrink(page, "Classic Sugar-Free Lemonade", "Medium");
  await page.getByRole("button", { name: /Checkout/ }).click();
  await page.getByRole("button", { name: "Cash", exact: true }).click();
  await page.getByRole("button", { name: "₱50", exact: true }).click();
  await page.getByRole("button", { name: "Complete order" }).click();
  await expect(page.getByText(/Order #\d+ saved/)).toBeVisible();
  await page.getByRole("button", { name: "New order" }).click();
}

test("offline orders sync on reconnect; a lost ack is retried without double counting", async ({
  page,
  context,
}) => {
  page.on("dialog", (d) => d.accept());
  await mockCatalog(context);
  const server = await mockOrders(context);
  await connectKiosk(page);
  await expect(page.getByRole("navigation", { name: "Series" })).toBeVisible();
  await expect(pill(page)).toHaveText("Online");

  await context.setOffline(true);
  await sellOne(page);
  await sellOne(page);
  await expect(pill(page)).toHaveText("Offline· 2 pending");
  expect(server.stored.size).toBe(0);

  server.mode = "drop-after-commit";
  await context.setOffline(false);

  // First push commits but its response is dropped; the backoff retry gets duplicates and clears the queue.
  await expect(pill(page)).toHaveText("Online", { timeout: 20_000 });
  expect(server.posts).toBeGreaterThanOrEqual(2);
  expect(server.stored.size).toBe(2);
  expect(server.sawLocalNo).toBe(false);
  expect(await idbCount(page, "outbox")).toBe(0);
  expect(await idbCount(page, "localMovements")).toBe(0);

  await page.reload();
  await expect(page.getByRole("navigation", { name: "Series" })).toBeVisible();
  await expect(pill(page)).toHaveText("Online");
  expect(await idbCount(page, "outbox")).toBe(0);
  expect(server.stored.size).toBe(2);
});

test("an order synced right after completion leaves nothing pending", async ({ page, context }) => {
  await mockCatalog(context);
  const server = await mockOrders(context);
  await connectKiosk(page);
  await sellOne(page);
  await expect(pill(page)).toHaveText("Online");
  expect(server.stored.size).toBe(1);
  expect(await idbCount(page, "outbox")).toBe(0);
});

test("server errors and rejections pause sync and keep the order", async ({ page, context }) => {
  await mockCatalog(context);
  const server = await mockOrders(context);
  server.mode = "error";
  await connectKiosk(page);
  await sellOne(page);
  await expect(pill(page)).toHaveText("Paused· 1 pending");
  await expect(page.getByTestId("sync-notice")).toHaveText("Sync paused — check connection");

  server.mode = "reject";
  await page.getByTestId("wordmark").dispatchEvent("pointerdown");
  await page.getByRole("button", { name: "Sync now" }).click();
  await expect(page.getByTestId("sync-notice")).toHaveText("Sync paused — 1 order needs review");
  await expect(pill(page)).toHaveText("Paused· 1 pending");
  expect(await idbCount(page, "outbox")).toBe(1);
});

test("401 on sync returns to setup with pending orders kept; reconnecting flushes them", async ({
  page,
  context,
}) => {
  page.on("dialog", (d) => d.accept());
  await mockCatalog(context);
  const server = await mockOrders(context);
  await connectKiosk(page);
  await context.setOffline(true);
  await sellOne(page);

  server.mode = "unauthorized";
  await context.setOffline(false);
  await expect(page.getByLabel("Kiosk key")).toBeVisible({ timeout: 20_000 });
  await expect(page.getByText("1 order is saved on this device")).toBeVisible();
  expect(await idbCount(page, "outbox")).toBe(1);
  expect(await idbCount(page, "localMovements")).toBeGreaterThan(0);

  server.mode = "ok";
  await page.getByLabel("Kiosk key").fill(KEY);
  await page.getByRole("button", { name: "Connect" }).click();
  await expect(pill(page)).toHaveText("Online");
  expect(server.stored.size).toBe(1);
  expect(await idbCount(page, "outbox")).toBe(0);
});

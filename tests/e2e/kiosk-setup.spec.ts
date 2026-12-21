import { expect, test } from "@playwright/test";
import { connectKiosk, idbCount, KEY, mockCatalog } from "./helpers";

// TEST-16 (FR-21, FAIL-4). Service worker blocked so every API-2 call hits the page-level mock directly.
test.use({ serviceWorkers: "block" });

test.describe("SCR-12 kiosk setup", () => {
  test("fresh kiosk shows setup, not the menu; short keys cannot submit", async ({
    page,
    context,
  }) => {
    await mockCatalog(context);
    await page.goto("/kiosk");
    await expect(page.getByText("Enter the kiosk key given by the owner")).toBeVisible();
    await expect(page.getByLabel("Kiosk key")).toHaveAttribute("type", "password");
    await expect(page.getByRole("navigation", { name: "Series" })).toHaveCount(0);

    await page.getByLabel("Kiosk key").fill("  short-key-15ch  ");
    await expect(page.getByRole("button", { name: "Connect" })).toBeDisabled();
  });

  test('wrong key stays on setup with "Key not accepted"', async ({ page, context }) => {
    await mockCatalog(context);
    await connectKiosk(page, "wrong-key-0123456789");
    await expect(page.getByRole("status").filter({ hasText: "Key not accepted" })).toBeVisible();
    await expect(page.getByLabel("Kiosk key")).toBeVisible();
  });

  test("offline shows the connect message", async ({ page, context }) => {
    const api = await mockCatalog(context);
    api.mode = "offline";
    await connectKiosk(page);
    await expect(
      page.getByText("Connect to the internet once to set up this device"),
    ).toBeVisible();
  });

  test("valid key stores key and catalog and opens the menu", async ({ page, context }) => {
    await mockCatalog(context);
    await connectKiosk(page);
    await expect(page.getByRole("navigation", { name: "Series" })).toBeVisible();
    await expect(page.getByTestId("wordmark")).toHaveText("Lelelemon");
    await expect(page.getByRole("button", { name: /^Classic Sugar-Free Lemonade/ })).toBeVisible();
    // Key is never rendered after entry.
    await expect(page.locator(`text=${KEY}`)).toHaveCount(0);

    await page.reload();
    await expect(page.getByRole("navigation", { name: "Series" })).toBeVisible();
  });

  test("long-press on the wordmark opens the staff menu", async ({ page, context }) => {
    await mockCatalog(context);
    await connectKiosk(page);
    const box = (await page.getByTestId("wordmark").boundingBox())!;
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await page.mouse.down();
    await page.waitForTimeout(1000);
    await page.mouse.up();

    const menu = page.getByRole("dialog", { name: "Staff menu" });
    await menu.getByRole("button", { name: "Sync now" }).click();
    await expect(menu.getByText("Menu is up to date")).toBeVisible();
    await menu.getByRole("button", { name: "Change key" }).click();
    await expect(page.getByLabel("Kiosk key")).toBeVisible();
    await page.getByRole("button", { name: "Cancel" }).click();
    await expect(page.getByRole("navigation", { name: "Series" })).toBeVisible();
  });

  test("later 401 clears the key, returns to setup and keeps the pending outbox", async ({
    page,
    context,
  }) => {
    page.on("dialog", (d) => d.accept()); // beforeunload while orders are pending
    const api = await mockCatalog(context);
    await connectKiosk(page);

    await page.getByRole("button", { name: /^Classic Sugar-Free Lemonade/ }).click();
    await page.getByRole("dialog").getByRole("button", { name: /^Add/ }).click();
    await page.getByRole("button", { name: /^Charge/ }).click();
    await page.getByRole("button", { name: "Cash", exact: true }).click();
    await page.getByRole("button", { name: "₱50", exact: true }).click();
    await page.getByRole("button", { name: "Complete order" }).click();
    await expect(page.getByText("Order #1 saved")).toBeVisible();
    expect(await idbCount(page, "outbox")).toBe(1);

    api.mode = "unauthorized";
    await page.reload();
    await expect(page.getByLabel("Kiosk key")).toBeVisible();
    await expect(page.getByText(/1 order is saved on this device/)).toBeVisible();
    expect(await idbCount(page, "outbox")).toBe(1);
  });
});

import { expect, test, type Page } from "@playwright/test";
import { apiCatalog, INGREDIENT } from "../fixtures/catalog";
import { addDrink, card, connectKiosk, idbCount, key, mockCatalog } from "./helpers";

// 1x1 PNG stands in for the owner's QR image.
const QR =
  "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==";

const withQr = {
  ...apiCatalog,
  settings: { ...apiCatalog.settings, gcashQr: QR },
  // Strawberry flavor out: that drink must be blocked.
  stock: { ...apiCatalog.stock, [INGREDIENT.flavorStrawberry]: 0 },
};

const pill = (page: Page) => page.getByTestId("sync-pill");

async function checkout(page: Page, method: "Cash" | "GCash") {
  await page.getByRole("button", { name: /^Charge/ }).click();
  await page.getByRole("button", { name: method, exact: true }).click();
}

async function newOrder(page: Page) {
  await page.getByRole("button", { name: "New order" }).click();
  await expect(page.getByRole("navigation", { name: "Series" })).toBeVisible();
}

test("TEST-15 + TEST-11 (queue only) + TEST-5: five orders offline, pending survives reload", async ({
  page,
  context,
}) => {
  page.on("dialog", (d) => d.accept()); // beforeunload while orders are pending
  await mockCatalog(context, withQr);
  await connectKiosk(page);
  await expect(page.getByRole("navigation", { name: "Series" })).toBeVisible();

  // Wait until the service worker controls the page so the shell is precached.
  await page.evaluate(() => navigator.serviceWorker.ready);
  await page.reload();
  await page.waitForFunction(() => navigator.serviceWorker.controller !== null);

  await context.setOffline(true);
  await page.reload();
  await expect(page.getByRole("button", { name: /^Classic Sugar-Free Lemonade/ })).toBeVisible();
  await expect(pill(page)).toHaveText(/Offline/);
  await expect(page.getByText("Offline — orders saved on this device")).toBeVisible();

  // Unavailable drink is greyed and cannot be added.
  const strawberry = card(page, "Lemon Soda Strawberry");
  await expect(strawberry).toContainText("Not available");
  await strawberry.click({ force: true }); // aria-disabled: Playwright would wait; a real tap still fires
  await expect(page.getByText("Not available right now")).toBeVisible();
  await expect(page.getByRole("dialog")).toBeHidden();

  // 1. Cash with change: ₱39 paid with ₱50.
  await addDrink(page, "Classic Sugar-Free Lemonade", "Medium");
  await checkout(page, "Cash");
  await page.getByRole("button", { name: "₱50", exact: true }).click();
  await expect(page.getByTestId("change")).toHaveText("₱11.00");
  await page.getByRole("button", { name: "Complete order" }).click();
  await expect(page.getByText("Order #1 saved")).toBeVisible();
  await expect(page.getByTestId("done-change")).toHaveText("₱11.00");
  await expect(page.getByText("Saved on device — will sync automatically")).toBeVisible();
  await newOrder(page);

  // 2. Cash below total is blocked, then exact cash gives zero change.
  await addDrink(page, "Classic Sugar-Free Lemonade", "Large");
  await checkout(page, "Cash");
  await key(page, "4").click();
  await expect(page.getByTestId("short")).toHaveText("₱45.00");
  await expect(page.getByRole("button", { name: "Complete order" })).toBeDisabled();
  await key(page, "9").click();
  await expect(page.getByTestId("cash-display")).toHaveText("₱49.00");
  await expect(page.getByTestId("change")).toHaveText("₱0.00");
  await page.getByRole("button", { name: "Complete order" }).click();
  await expect(page.getByText("Order #2 saved")).toBeVisible();
  await newOrder(page);

  // 3. Both add-ons on one drink: ₱39 + ₱10 + ₱10.
  await addDrink(page, "Classic Sugar-Free Lemonade", "Medium", ["Nata de Coco", "Fruit Jelly"]);
  await checkout(page, "Cash");
  await expect(page.getByTestId("pay-total")).toHaveText("₱59.00");
  await page.getByRole("button", { name: "₱100", exact: true }).click();
  await page.getByRole("button", { name: "Complete order" }).click();
  await expect(page.getByTestId("done-change")).toHaveText("₱41.00");
  await newOrder(page);

  // 4. GCash with QR.
  await addDrink(page, "Classic Sugar-Free Lemonade", "Large", ["Fruit Jelly"]);
  await checkout(page, "GCash");
  await expect(page.getByRole("img", { name: "GCash QR code for payment" })).toBeVisible();
  await page.getByRole("button", { name: "Payment received" }).click();
  await expect(page.getByText("Order #4 saved")).toBeVisible();
  await expect(page.getByTestId("done-change")).toHaveCount(0);
  await newOrder(page);

  // 5. Quantity 2 from the cart, large bill.
  await addDrink(page, "Classic Sugar-Free Lemonade", "Medium");
  const order = page.getByRole("region", { name: "Order Menu" });
  await order.getByRole("button", { name: /^Classic Sugar-Free Lemonade/ }).click();
  await order.getByRole("button", { name: "More Classic Sugar-Free Lemonade" }).click();
  await expect(page.getByTestId("cart-total")).toHaveText("₱78.00");
  await expect(page.getByRole("button", { name: /^Charge/ })).toHaveText("Charge ₱78.00");
  await checkout(page, "Cash");
  await page.getByRole("button", { name: "₱1,000", exact: true }).click();
  await page.getByRole("button", { name: "Complete order" }).click();
  await expect(page.getByTestId("done-change")).toHaveText("₱922.00");
  await newOrder(page);

  await expect(pill(page)).toContainText("5 pending");
  expect(await idbCount(page, "outbox")).toBe(5);

  await page.reload();
  await expect(page.getByRole("button", { name: /^Classic Sugar-Free Lemonade/ })).toBeVisible();
  await expect(pill(page)).toContainText("5 pending");
  expect(await idbCount(page, "outbox")).toBe(5);
});

test("GCash without a QR shows the setup message and keeps cash available", async ({
  page,
  context,
}) => {
  await mockCatalog(context);
  await connectKiosk(page);
  await addDrink(page, "Classic Sugar-Free Lemonade", "Medium");
  await checkout(page, "GCash");
  await expect(page.getByText("No GCash QR set. Ask the owner, or take cash.")).toBeVisible();
  await expect(page.getByRole("button", { name: "Payment received" })).toHaveCount(0);
  await page.getByRole("button", { name: "Take cash" }).click();
  await expect(page.getByRole("group", { name: "Cash keypad" })).toBeVisible();
});

test("cart survives a reload and returns to the cart screen", async ({ page, context }) => {
  await mockCatalog(context);
  await connectKiosk(page);
  await addDrink(page, "Classic Sugar-Free Lemonade", "Medium", ["Nata de Coco"]);
  await page.reload();
  await expect(page.getByRole("heading", { name: "Order Menu" })).toBeVisible();
  await expect(page.getByTestId("cart-total")).toHaveText("₱49.00");
});

test("cash keypad shows live change with centavos and the done screen repeats it", async ({
  page,
  context,
}) => {
  await mockCatalog(context);
  await connectKiosk(page);
  await expect(page.getByRole("button", { name: /^Charge/ })).toBeDisabled();
  await expect(page.getByText("Tap a drink to start an order")).toBeVisible();

  // Clear-all needs a confirm; "Keep" leaves the order alone.
  await addDrink(page, "Classic Sugar-Free Lemonade", "Medium");
  await page.getByRole("button", { name: "Clear order" }).click();
  await page.getByRole("button", { name: "Keep" }).click();
  await expect(page.getByTestId("cart-total")).toHaveText("₱39.00");

  await checkout(page, "Cash");
  await expect(page.getByTestId("pay-total")).toHaveText("₱39.00");
  await expect(page.getByTestId("short")).toHaveText("₱39.00");
  await expect(page.getByRole("button", { name: "Complete order" })).toBeDisabled();

  // "5", "0", ".", ".", "2", "5", "9": the second "." and a third decimal are ignored.
  for (const k of ["5", "0", ".", ".", "2", "5", "9"]) await key(page, k).click();
  await expect(page.getByTestId("cash-display")).toHaveText("₱50.25");
  await expect(page.getByTestId("change")).toHaveText("₱11.25");

  // Backspace, then a quick bill replaces the typed entry; Exact gives zero change.
  await page.getByRole("button", { name: "Delete last digit" }).click();
  await expect(page.getByTestId("cash-display")).toHaveText("₱50.20");
  await page.getByRole("button", { name: "₱100", exact: true }).click();
  await expect(page.getByTestId("change")).toHaveText("₱61.00");
  await page.getByRole("button", { name: "Exact", exact: true }).click();
  await expect(page.getByText("Exact amount · Change")).toBeVisible();
  await expect(page.getByTestId("change")).toHaveText("₱0.00");

  // Physical keyboard works too: clear "39.00" with Backspace, then type.
  for (let i = 0; i < 5; i++) await page.keyboard.press("Backspace");
  await expect(page.getByTestId("cash-display")).toHaveText("₱0.00");
  await page.keyboard.type("40.5");
  await expect(page.getByTestId("change")).toHaveText("₱1.50");

  // API-1 is not mocked here: stay offline so the post-order sync cannot hit the real server.
  await context.setOffline(true);
  await page.getByRole("button", { name: "Complete order" }).click();
  await expect(page.getByText("Order #1 saved")).toBeVisible();
  await expect(page.getByTestId("done-total")).toHaveText("₱39.00");
  await expect(page.getByTestId("done-cash")).toHaveText("₱40.50");
  await expect(page.getByTestId("done-change")).toHaveText("₱1.50");
  await page.getByRole("button", { name: "New order" }).click();
  await expect(page.getByTestId("cart-total")).toHaveText("₱0.00");

  // Clear-all with confirm empties the order.
  await addDrink(page, "Classic Sugar-Free Lemonade", "Medium");
  await page.getByRole("button", { name: "Clear order" }).click();
  await page.getByRole("button", { name: "Clear all" }).click();
  await expect(page.getByText("Tap a drink to start an order")).toBeVisible();
});

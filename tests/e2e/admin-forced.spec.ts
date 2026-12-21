import { existsSync } from "node:fs";
import { randomUUID } from "node:crypto";
import { expect, test } from "@playwright/test";
import { PrismaClient } from "@prisma/client";
import argon2 from "argon2";

// FLOW-6 / TEST-6 / FAIL-3 in the browser: a first login with must_change_password lands on the forced
// settings page, every other admin page and API stays closed, and a valid username + password change
// opens the dashboard. Uses a throwaway authtest-* user, never the seeded admin; afterAll deletes it.
if (!process.env.DATABASE_URL && existsSync(".env.local")) process.loadEnvFile(".env.local");

const PASSWORD = "correct-horse-1";
const NEW_PASSWORD = "battery-staple-2";
const EMPTY = "No sales recorded yet. Sales appear after the kiosk syncs.";

test.describe("FLOW-6 first login (real database)", () => {
  test.skip(!process.env.DATABASE_URL, "needs DATABASE_URL");
  test.describe.configure({ timeout: 120_000 });

  const db = new PrismaClient();
  const tag = randomUUID().slice(0, 8);
  const username = `authtest-first-${tag}`;
  const renamed = `authtest-owner-${tag}`;
  let userId = "";

  test.beforeAll(async () => {
    const user = await db.user.create({
      data: {
        username,
        passwordHash: await argon2.hash(PASSWORD, { type: argon2.argon2id }),
        mustChangePassword: true,
      },
    });
    userId = user.id;
  });

  test.afterAll(async () => {
    await db.user.deleteMany({ where: { id: userId } });
    await db.$disconnect();
  });

  test("forced change gates admin until a new username and password are saved", async ({
    page,
  }) => {
    const errors: string[] = [];
    page.on("console", (m) => m.type() === "error" && errors.push(`console: ${m.text()}`));
    page.on("pageerror", (e) => errors.push(`pageerror: ${e.message}`));

    await page.goto("/admin");
    await expect(page).toHaveURL(/\/admin\/login/);
    await page.getByLabel("Username").fill(username);
    await page.getByLabel("Password", { exact: true }).fill(PASSWORD);
    await page.getByRole("button", { name: "Sign in" }).click();

    // Lands on the forced settings page with the Doc 3 banner; the QR section stays hidden.
    await expect(page).toHaveURL(/\/admin\/settings\?force=1$/);
    await expect(page.getByRole("status").filter({ hasText: "default credentials" })).toContainText(
      "Set a new username and password before using the dashboard.",
    );
    await expect(page.getByLabel("GCash QR image")).toHaveCount(0);

    // Every other admin page redirects back; admin APIs answer 403.
    await page.goto("/admin/inventory");
    await expect(page).toHaveURL(/\/admin\/settings\?force=1$/);
    const blocked = await page.request.get("/api/v1/admin/dashboard");
    expect(blocked.status()).toBe(403);
    expect((await blocked.json()).error.code).toBe("PASSWORD_CHANGE_REQUIRED");

    // Client validation, then a valid change.
    await page.getByLabel("Username").fill(renamed);
    await page.getByLabel("Current password").fill(PASSWORD);
    await page.getByLabel("New password", { exact: true }).fill(NEW_PASSWORD);
    await page.getByLabel("Confirm new password").fill("something-else");
    await page.getByRole("button", { name: "Save account" }).click();
    await expect(page.getByText("Passwords do not match.")).toBeVisible();
    await page.getByLabel("Confirm new password").fill(NEW_PASSWORD);

    // Empty-DB dashboard state, independent of whatever the shared database holds right now.
    await page.route(
      (url) => url.pathname === "/api/v1/admin/dashboard",
      (route) =>
        route.fulfill({
          json: {
            success: true,
            data: {
              salesTodayCentavos: 0,
              ordersToday: 0,
              avgOrderCentavos: 0,
              series: Array.from({ length: 7 }, (_, i) => ({
                date: `2026-12-${String(15 + i).padStart(2, "0")}`,
                totalCentavos: 0,
                orders: 0,
              })),
              topDrinks: [],
              restockTop: [],
              lastSyncedAt: null,
            },
            error: null,
          },
        }),
    );
    await page.getByRole("button", { name: "Save account" }).click();
    await expect(page.getByRole("heading", { name: "Dashboard", level: 1 })).toBeVisible();
    await expect(page.getByText(EMPTY)).toHaveCount(2);
    await expect(page.getByText("Last kiosk sync: never")).toBeVisible();
    await expect(page.locator("main")).not.toContainText("NaN");
    expect((await page.request.get("/api/v1/admin/dashboard")).status()).toBe(200);

    const user = await db.user.findUniqueOrThrow({ where: { id: userId } });
    expect(user).toMatchObject({ username: renamed, mustChangePassword: false });
    expect(await argon2.verify(user.passwordHash, NEW_PASSWORD)).toBe(true);
    expect(errors).toEqual([]);
  });
});

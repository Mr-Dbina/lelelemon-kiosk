import { existsSync } from "node:fs";
import { randomInt, randomUUID } from "node:crypto";
import { NextRequest } from "next/server";
import { unstable_doesMiddlewareMatch } from "next/experimental/testing/server";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

// Runs against the configured database. Uses its own throwaway users (never the seeded admin) and
// deletes them afterwards.
if (!process.env.DATABASE_URL && existsSync(".env.local")) process.loadEnvFile(".env.local");

describe.skipIf(!process.env.DATABASE_URL)("auth (Phase 3)", async () => {
  const { db } = await import("@/lib/db");
  const { hashPassword, getSessionUser } = await import("@/lib/auth");
  const { SESSION_COOKIE, signSession } = await import("@/lib/auth-token");
  const { middleware, config } = await import("@/middleware");
  const login = (await import("@/app/api/v1/auth/login/route")).POST;
  const logout = (await import("@/app/api/v1/auth/logout/route")).POST;
  const account = (await import("@/app/api/v1/admin/account/route")).POST;

  const PASSWORD = "correct-horse-1";
  const tag = randomUUID().slice(0, 8);
  const createdIds: string[] = [];

  async function makeUser(name: string, mustChangePassword = false) {
    const user = await db.user.create({
      data: {
        username: `authtest-${name}-${tag}`,
        passwordHash: await hashPassword(PASSWORD),
        mustChangePassword,
      },
    });
    createdIds.push(user.id);
    return user;
  }

  const randomIp = () => `10.${randomInt(256)}.${randomInt(256)}.${randomInt(256)}`;

  function post(url: string, body: unknown, opts: { ip?: string; cookie?: string } = {}) {
    const headers: Record<string, string> = {
      "content-type": "application/json",
      "x-forwarded-for": opts.ip ?? randomIp(),
    };
    if (opts.cookie) headers.cookie = `${SESSION_COOKIE}=${opts.cookie}`;
    return new NextRequest(`http://localhost${url}`, {
      method: "POST",
      headers,
      body: JSON.stringify(body),
    });
  }

  const doLogin = (username: string, password: string, ip?: string) =>
    login(post("/api/v1/auth/login", { username, password }, { ip }));

  /** Session token value from a Set-Cookie header. */
  function tokenOf(res: Response): string {
    const match = res.headers.get("set-cookie")?.match(new RegExp(`${SESSION_COOKIE}=([^;]*)`));
    return match?.[1] ?? "";
  }

  const guard = (path: string, token?: string) =>
    middleware(
      new NextRequest(`http://localhost${path}`, {
        headers: token ? { cookie: `${SESSION_COOKIE}=${token}` } : {},
      }),
    );

  const changeAccount = (token: string, body: Record<string, string>) =>
    account(post("/api/v1/admin/account", body, { cookie: token }));

  beforeAll(() => db.$connect());
  afterAll(async () => {
    await db.user.deleteMany({ where: { id: { in: createdIds } } });
    await db.$disconnect();
  });

  it("logs in with a correct password and sets an HttpOnly SameSite=Lax 12 h cookie", async () => {
    const user = await makeUser("ok");
    const res = await doLogin(user.username, PASSWORD);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({
      success: true,
      data: { mustChangePassword: false },
      error: null,
    });
    const cookie = res.headers.get("set-cookie") ?? "";
    expect(cookie).toMatch(/HttpOnly/);
    expect(cookie).toMatch(/SameSite=Lax/);
    expect(cookie).toMatch(/Max-Age=43200/);
    expect(cookie).not.toMatch(/argon2|password/i);
    expect((await getSessionUser(tokenOf(res)))?.id).toBe(user.id);
  });

  it("lowercases and trims the username", async () => {
    const user = await makeUser("case");
    const res = await doLogin(`  ${user.username.toUpperCase()}  `, PASSWORD);
    expect(res.status).toBe(200);
  });

  it("gives the same generic error for an unknown username and a wrong password", async () => {
    const user = await makeUser("generic");
    const unknown = await doLogin(`nobody-${tag}`, PASSWORD);
    const wrong = await doLogin(user.username, "wrong-password");
    expect(unknown.status).toBe(401);
    expect(wrong.status).toBe(401);
    const a = await unknown.json();
    expect(a.error.code).toBe("INVALID_CREDENTIALS");
    expect(await wrong.json()).toEqual(a);
  });

  it("TEST-13: locks for 15 minutes after 5 failures, even with the right password", async () => {
    const user = await makeUser("lock");
    for (let i = 1; i <= 4; i++) {
      expect((await doLogin(user.username, `wrong-${i}`)).status).toBe(401);
    }
    const fifth = await doLogin(user.username, "wrong-5");
    expect(fifth.status).toBe(429);
    expect((await fifth.json()).error).toMatchObject({
      code: "TOO_MANY_ATTEMPTS",
      message: "Too many attempts. Try again in 15 minutes.",
    });

    const row = await db.user.findUniqueOrThrow({ where: { id: user.id } });
    const minutes = (row.lockedUntil!.getTime() - Date.now()) / 60_000;
    expect(minutes).toBeGreaterThan(14);
    expect(minutes).toBeLessThanOrEqual(15.1);

    const correctWhileLocked = await doLogin(user.username, PASSWORD);
    expect(correctWhileLocked.status).toBe(429);

    // Lock expired: the right password works and the counters reset.
    await db.user.update({
      where: { id: user.id },
      data: { lockedUntil: new Date(Date.now() - 1000), failedAttempts: 3 },
    });
    expect((await doLogin(user.username, PASSWORD)).status).toBe(200);
    const reset = await db.user.findUniqueOrThrow({ where: { id: user.id } });
    expect(reset.failedAttempts).toBe(0);
    expect(reset.lockedUntil).toBeNull();
  });

  it("rate limits login to 5 requests a minute per IP", async () => {
    const ip = randomIp();
    for (let i = 0; i < 5; i++) {
      expect((await login(post("/api/v1/auth/login", {}, { ip }))).status).toBe(400);
    }
    const sixth = await login(post("/api/v1/auth/login", {}, { ip }));
    expect(sixth.status).toBe(429);
    expect((await sixth.json()).error.code).toBe("TOO_MANY_ATTEMPTS");
  });

  it("guards admin pages and APIs when signed out, and never matches kiosk or health", async () => {
    const page = await guard("/admin/settings");
    expect(page.status).toBe(307);
    expect(page.headers.get("location")).toBe(
      "http://localhost/admin/login?next=%2Fadmin%2Fsettings",
    );

    const api = await guard("/api/v1/admin/dashboard");
    expect(api.status).toBe(401);
    expect((await api.json()).error.code).toBe("UNAUTHORIZED");

    expect((await guard("/admin/login")).headers.get("x-middleware-next")).toBe("1");
    expect((await guard("/admin", "tampered.token.value")).status).toBe(307);

    for (const url of ["/kiosk", "/api/v1/health", "/api/v1/auth/login", "/api/v1/auth/logout"]) {
      expect(unstable_doesMiddlewareMatch({ config, url })).toBe(false);
    }
    for (const url of ["/admin", "/admin/settings", "/api/v1/admin/account"]) {
      expect(unstable_doesMiddlewareMatch({ config, url })).toBe(true);
    }

    // The account API re-checks the session itself.
    expect(
      (await changeAccount("", { username: "x", currentPassword: "x", newPassword: "x" })).status,
    ).toBe(401);
  });

  it("rejects an expired session token", async () => {
    const user = await makeUser("expired");
    const expired = await signSession({ sub: user.id, sv: 1, mcp: false }, -60);
    expect(await getSessionUser(expired)).toBeNull();
    expect((await guard("/admin", expired)).status).toBe(307);
  });

  it("TEST-6: forced change blocks admin until a valid credential change, then invalidates old sessions", async () => {
    const user = await makeUser("forced", true);
    const other = await makeUser("taken");

    const res = await doLogin(user.username, PASSWORD);
    expect((await res.json()).data).toEqual({ mustChangePassword: true });
    const token = tokenOf(res);
    const otherDevice = tokenOf(await doLogin(user.username, PASSWORD));

    // Pages redirect to settings; APIs 403 except account update.
    const page = await guard("/admin", token);
    expect(page.status).toBe(307);
    expect(page.headers.get("location")).toBe("http://localhost/admin/settings?force=1");
    expect((await guard("/admin/settings", token)).headers.get("x-middleware-next")).toBe("1");
    const api = await guard("/api/v1/admin/dashboard", token);
    expect(api.status).toBe(403);
    expect((await api.json()).error.code).toBe("PASSWORD_CHANGE_REQUIRED");
    expect((await guard("/api/v1/admin/account", token)).headers.get("x-middleware-next")).toBe(
      "1",
    );

    const newUsername = `authtest-renamed-${tag}`;
    const newPassword = "brand-new-pass-9";

    // Wrong current password: 401, flag unchanged.
    const wrong = await changeAccount(token, {
      username: newUsername,
      currentPassword: "nope",
      newPassword,
    });
    expect(wrong.status).toBe(401);
    expect((await wrong.json()).error.code).toBe("WRONG_PASSWORD");
    expect((await db.user.findUniqueOrThrow({ where: { id: user.id } })).mustChangePassword).toBe(
      true,
    );

    // Weak and unchanged passwords: 400.
    const weak = await changeAccount(token, {
      username: newUsername,
      currentPassword: PASSWORD,
      newPassword: "short",
    });
    expect(weak.status).toBe(400);
    expect((await weak.json()).error.details).toContainEqual({
      field: "newPassword",
      message: "Use at least 8 characters.",
    });
    const same = await changeAccount(token, {
      username: newUsername,
      currentPassword: PASSWORD,
      newPassword: PASSWORD,
    });
    expect(same.status).toBe(400);

    // Username collision (case-insensitive): 409.
    const taken = await changeAccount(token, {
      username: other.username.toUpperCase(),
      currentPassword: PASSWORD,
      newPassword,
    });
    expect(taken.status).toBe(409);
    expect((await taken.json()).error.code).toBe("USERNAME_TAKEN");

    // Valid change.
    const changed = await changeAccount(token, {
      username: newUsername.toUpperCase(),
      currentPassword: PASSWORD,
      newPassword,
    });
    expect(changed.status).toBe(200);
    expect(await changed.json()).toEqual({
      success: true,
      data: { username: newUsername },
      error: null,
    });
    const row = await db.user.findUniqueOrThrow({ where: { id: user.id } });
    expect(row.mustChangePassword).toBe(false);
    expect(row.username).toBe(newUsername);

    // This browser gets a fresh token and the dashboard opens.
    const fresh = tokenOf(changed);
    expect((await getSessionUser(fresh))?.id).toBe(user.id);
    expect((await guard("/admin", fresh)).headers.get("x-middleware-next")).toBe("1");

    // Older tokens (this one and the other device) no longer work.
    expect(await getSessionUser(token)).toBeNull();
    expect(await getSessionUser(otherDevice)).toBeNull();
    expect(
      (
        await changeAccount(otherDevice, {
          username: newUsername,
          currentPassword: newPassword,
          newPassword: "another-pass-1",
        })
      ).status,
    ).toBe(401);

    // Old password fails; new one works.
    expect((await doLogin(newUsername, PASSWORD)).status).toBe(401);
    expect((await doLogin(newUsername, newPassword)).status).toBe(200);
  });

  it("logout returns 204 and clears the cookie", async () => {
    const res = logout();
    expect(res.status).toBe(204);
    expect(res.headers.get("set-cookie")).toMatch(new RegExp(`^${SESSION_COOKIE}=; .*Max-Age=0`));
  });
});

import argon2 from "argon2";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { z } from "zod";
import { rejectCrossOrigin } from "@/lib/api/origin";
import { fail } from "@/lib/api/responses";
import { SESSION_COOKIE, readSession } from "@/lib/auth-token";
import { db } from "@/lib/db";
import { logger } from "@/lib/logger";

// Node-only half of auth (argon2 + Prisma). Middleware uses auth-token.ts instead.

export const MAX_FAILED_ATTEMPTS = 5; // SEC-4; lock length is the '15 minutes' literal below

/** Trimmed, lowercased, CHECK-compatible username (TBL-1). */
export const usernameSchema = z
  .string()
  .trim()
  .toLowerCase()
  .regex(/^[a-z0-9_.-]{3,32}$/, "Use 3 to 32 characters: a-z, 0-9, _ . -");

export const loginSchema = z.object({
  username: usernameSchema,
  password: z.string().min(1).max(256),
});

export type SessionUser = {
  id: string;
  username: string;
  mustChangePassword: boolean;
  sessionVersion: number;
};

export type LoginResult =
  | { ok: true; user: SessionUser }
  | { ok: false; code: "INVALID_CREDENTIALS" | "TOO_MANY_ATTEMPTS" };

const userSelect = {
  id: true,
  username: true,
  mustChangePassword: true,
  sessionVersion: true,
} as const;

export const hashPassword = (password: string) => argon2.hash(password, { type: argon2.argon2id });

// Verified against when the username is unknown, so both cases take the same time.
let dummyHash: Promise<string> | undefined;

/** SEC-1/SEC-4 login check. Never says whether the username exists. */
export async function authenticate(username: string, password: string): Promise<LoginResult> {
  const user = await db.user.findFirst({
    where: { username },
    select: { ...userSelect, passwordHash: true, lockedUntil: true },
  });
  if (!user) {
    await argon2.verify(await (dummyHash ??= hashPassword("not-a-real-password")), password);
    return { ok: false, code: "INVALID_CREDENTIALS" };
  }
  // Locked: refuse even the right password until the lock expires.
  if (user.lockedUntil && user.lockedUntil > new Date())
    return { ok: false, code: "TOO_MANY_ATTEMPTS" };

  if (await argon2.verify(user.passwordHash, password)) {
    await db.user.update({
      where: { id: user.id },
      data: { failedAttempts: 0, lockedUntil: null },
    });
    const { id, username: name, mustChangePassword, sessionVersion } = user;
    return { ok: true, user: { id, username: name, mustChangePassword, sessionVersion } };
  }

  // Atomic so parallel failures cannot skip the lock. The 5th failure locks and restarts the count.
  const [row] = await db.$queryRaw<{ locked: boolean }[]>`
    UPDATE users SET
      failed_attempts = CASE WHEN failed_attempts + 1 >= ${MAX_FAILED_ATTEMPTS} THEN 0 ELSE failed_attempts + 1 END,
      locked_until = CASE WHEN failed_attempts + 1 >= ${MAX_FAILED_ATTEMPTS} THEN now() + interval '15 minutes' ELSE locked_until END,
      updated_at = now()
    WHERE id = ${user.id}::uuid
    RETURNING coalesce(locked_until > now(), false) AS locked`;
  if (row?.locked) {
    logger.warn("admin account locked", { route: "auth", userId: user.id });
    return { ok: false, code: "TOO_MANY_ATTEMPTS" };
  }
  return { ok: false, code: "INVALID_CREDENTIALS" };
}

/** Session user from a cookie value, or null if the token is invalid, expired, or from an older session_version. */
export async function getSessionUser(token: string | undefined): Promise<SessionUser | null> {
  const claims = await readSession(token);
  if (!claims) return null;
  const user = await db.user.findUnique({ where: { id: claims.sub }, select: userSelect });
  return user && user.sessionVersion === claims.sv ? user : null;
}

/** Server-component guard: DB-checked session; forced change enforced from DB state, not the URL. */
export async function requireAdminPage(opts: { allowForced?: boolean } = {}): Promise<SessionUser> {
  const user = await getSessionUser((await cookies()).get(SESSION_COOKIE)?.value);
  if (!user) redirect("/admin/login");
  if (user.mustChangePassword && !opts.allowForced) redirect("/admin/settings?force=1");
  return user;
}

/**
 * Route-handler guard for /api/v1/admin/* (SEC-8, defense in depth behind middleware): DB-checked
 * session, and 403 while a password change is pending (SEC-14), then the SEC-7 Origin check on
 * mutating methods (after auth, so signed-out stays 401). Returns the user or an error Response.
 */
export async function requireAdminApi(
  req: Request & { cookies: { get(name: string): { value: string } | undefined } },
): Promise<SessionUser | Response> {
  const user = await getSessionUser(req.cookies.get(SESSION_COOKIE)?.value);
  if (!user) return fail(401, "UNAUTHORIZED", "Sign in to continue.");
  if (user.mustChangePassword)
    return fail(403, "PASSWORD_CHANGE_REQUIRED", "Change your password before continuing.");
  return rejectCrossOrigin(req) ?? user;
}

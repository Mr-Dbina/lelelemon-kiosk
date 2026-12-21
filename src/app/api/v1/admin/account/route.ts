import argon2 from "argon2";
import { Prisma } from "@prisma/client";
import type { NextRequest } from "next/server";
import { z } from "zod";
import { rejectCrossOrigin } from "@/lib/api/origin";
import { fail, ok } from "@/lib/api/responses";
import { getSessionUser, hashPassword, usernameSchema } from "@/lib/auth";
import { SESSION_COOKIE, sessionCookie, signSession } from "@/lib/auth-token";
import { db } from "@/lib/db";

export const dynamic = "force-dynamic";

const bodySchema = z
  .object({
    username: usernameSchema,
    currentPassword: z.string().min(1, "Enter your current password.").max(256),
    newPassword: z.string().min(8, "Use at least 8 characters.").max(256),
  })
  .refine((b) => b.newPassword !== b.currentPassword, {
    path: ["newPassword"],
    message: "New password must differ from the current one.",
  });

// API-12: change username/password. Allowed while must_change_password is set (SEC-14).
export async function POST(req: NextRequest) {
  const user = await getSessionUser(req.cookies.get(SESSION_COOKIE)?.value);
  if (!user) return fail(401, "UNAUTHORIZED", "Sign in to continue.");
  const crossOrigin = rejectCrossOrigin(req);
  if (crossOrigin) return crossOrigin;

  const body = bodySchema.safeParse(await req.json().catch(() => null));
  if (!body.success) {
    const details = body.error.issues.map((i) => ({ field: i.path.join("."), message: i.message }));
    return fail(400, "VALIDATION_ERROR", "Check the highlighted fields.", details);
  }
  const { username, currentPassword, newPassword } = body.data;

  const { passwordHash } = await db.user.findUniqueOrThrow({
    where: { id: user.id },
    select: { passwordHash: true },
  });
  if (!(await argon2.verify(passwordHash, currentPassword))) {
    return fail(401, "WRONG_PASSWORD", "Current password is incorrect.");
  }

  let sessionVersion: number;
  try {
    ({ sessionVersion } = await db.user.update({
      where: { id: user.id },
      data: {
        username,
        passwordHash: await hashPassword(newPassword),
        mustChangePassword: false,
        sessionVersion: { increment: 1 }, // invalidates every older session token
      },
      select: { sessionVersion: true },
    }));
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
      return fail(409, "USERNAME_TAKEN", "That username is already taken.", [
        { field: "username", message: "That username is already taken." },
      ]);
    }
    throw error;
  }

  // Keep this browser signed in with a token for the new session version.
  const res = ok({ username });
  res.headers.append(
    "Set-Cookie",
    sessionCookie(await signSession({ sub: user.id, sv: sessionVersion, mcp: false })),
  );
  return res;
}

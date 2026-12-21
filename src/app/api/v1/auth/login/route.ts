import type { NextRequest } from "next/server";
import { fail, ok } from "@/lib/api/responses";
import { clientIp, takeToken } from "@/lib/api/rate-limit";
import { authenticate, loginSchema } from "@/lib/auth";
import { sessionCookie, signSession } from "@/lib/auth-token";

export const dynamic = "force-dynamic";

// API-3: public login. 5 requests/min per IP (best-effort) on top of the DB lockout (SEC-4).
export async function POST(req: NextRequest) {
  if (!takeToken(`login:${clientIp(req)}`, 5)) {
    return fail(429, "TOO_MANY_ATTEMPTS", "Too many attempts. Try again in a minute.");
  }

  const body = loginSchema.safeParse(await req.json().catch(() => null));
  if (!body.success) return fail(400, "VALIDATION_ERROR", "Enter a valid username and password.");

  const result = await authenticate(body.data.username, body.data.password);
  if (!result.ok) {
    return result.code === "TOO_MANY_ATTEMPTS"
      ? fail(429, "TOO_MANY_ATTEMPTS", "Too many attempts. Try again in 15 minutes.")
      : fail(401, "INVALID_CREDENTIALS", "Incorrect username or password.");
  }

  const { id, sessionVersion, mustChangePassword } = result.user;
  const res = ok({ mustChangePassword });
  res.headers.append(
    "Set-Cookie",
    sessionCookie(await signSession({ sub: id, sv: sessionVersion, mcp: mustChangePassword })),
  );
  return res;
}

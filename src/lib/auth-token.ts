import { decode, encode } from "next-auth/jwt";
import { getEnv } from "@/lib/env";

// Edge-safe half of auth (no argon2, no Prisma): imported by middleware. Tokens are Auth.js v5
// encrypted JWTs (JWE, key derived from AUTH_SECRET + cookie name).

export const SESSION_MAX_AGE = 12 * 60 * 60; // SEC-2: 12 h

const secure = process.env.NODE_ENV === "production";
export const SESSION_COOKIE = secure ? "__Secure-authjs.session-token" : "authjs.session-token";

/** sub = user id, sv = users.session_version, mcp = must_change_password at issue time. */
export type SessionClaims = { sub: string; sv: number; mcp: boolean };

export function signSession(claims: SessionClaims, maxAge = SESSION_MAX_AGE): Promise<string> {
  return encode({ token: claims, secret: getEnv().AUTH_SECRET, salt: SESSION_COOKIE, maxAge });
}

/** Verified claims, or null when the token is missing, tampered with, or expired. */
export async function readSession(token: string | undefined): Promise<SessionClaims | null> {
  if (!token) return null;
  try {
    const t = await decode({ token, secret: getEnv().AUTH_SECRET, salt: SESSION_COOKIE });
    if (typeof t?.sub === "string" && typeof t.sv === "number" && typeof t.mcp === "boolean") {
      return { sub: t.sub, sv: t.sv, mcp: t.mcp };
    }
  } catch {
    // Invalid or expired token: treat as signed out.
  }
  return null;
}

/** Set-Cookie value. Empty token clears the cookie. */
export function sessionCookie(token: string): string {
  const maxAge = token ? SESSION_MAX_AGE : 0;
  return `${SESSION_COOKIE}=${token}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAge}${secure ? "; Secure" : ""}`;
}

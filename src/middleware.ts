import { NextResponse, type NextRequest } from "next/server";
import { fail } from "@/lib/api/responses";
import { SESSION_COOKIE, readSession } from "@/lib/auth-token";

// SEC-3 / SEC-14 guard. Edge runtime: verifies the signed session cookie only. Route handlers and
// admin pages re-check the session against the DB (session_version) via src/lib/auth.ts.
export async function middleware(req: NextRequest) {
  const { pathname, search } = req.nextUrl;
  if (pathname === "/admin/login") return NextResponse.next();

  const isApi = pathname.startsWith("/api/");
  const claims = await readSession(req.cookies.get(SESSION_COOKIE)?.value);

  if (!claims) {
    if (isApi) return fail(401, "UNAUTHORIZED", "Sign in to continue.");
    const login = new URL("/admin/login", req.url);
    login.searchParams.set("next", pathname + search);
    return NextResponse.redirect(login);
  }

  if (claims.mcp) {
    if (isApi && pathname !== "/api/v1/admin/account") {
      return fail(403, "PASSWORD_CHANGE_REQUIRED", "Change your password before continuing.");
    }
    if (!isApi && pathname !== "/admin/settings") {
      return NextResponse.redirect(new URL("/admin/settings?force=1", req.url));
    }
  }
  return NextResponse.next();
}

// /kiosk, /api/v1/health, /api/v1/auth/* and /api/v1/sync/* never reach this guard.
export const config = { matcher: ["/admin/:path*", "/api/v1/admin/:path*"] };

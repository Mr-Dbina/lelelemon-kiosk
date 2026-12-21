import { sessionCookie } from "@/lib/auth-token";

export const dynamic = "force-dynamic";

// API-4: clears the session cookie. Allowed while a password change is pending (SEC-14).
export function POST() {
  return new Response(null, { status: 204, headers: { "Set-Cookie": sessionCookie("") } });
}

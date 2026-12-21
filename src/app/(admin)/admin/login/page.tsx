import type { Metadata } from "next";
import { LoginForm } from "./login-form";

export const metadata: Metadata = { title: "Sign in · Lelelemon" };

// Only same-site admin paths are allowed as the post-login target (no open redirect).
function safeNext(next: string | string[] | undefined): string {
  return typeof next === "string" &&
    /^\/admin(\/|\?|$)/.test(next) &&
    !next.startsWith("/admin/login")
    ? next
    : "/admin";
}

// SCR-6 Admin Login.
export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { next } = await searchParams;
  return (
    <main className="flex min-h-screen items-center justify-center p-4">
      <div className="w-full max-w-sm rounded border border-line bg-surface p-6">
        <h1 className="font-display text-[30px] font-semibold leading-tight text-wordmark">
          Lelelemon
        </h1>
        <p className="mb-6 text-sm text-text-2">
          {next ? "Sign in to continue." : "Sign in to the admin dashboard."}
        </p>
        <LoginForm next={safeNext(next)} />
      </div>
    </main>
  );
}

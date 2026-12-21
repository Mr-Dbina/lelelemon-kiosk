import type { Metadata } from "next";
import { LoginMascot } from "@/components/admin/login-mascot";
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
  // Layout and colors ported from Lelelemon-Inventory-System. Light-only literal colors, like the
  // source, so the page looks the same under the admin dark theme.
  return (
    <div className="flex min-h-[100dvh] items-center justify-center bg-[#EEF6DC] p-3 font-sans text-[#1e242b] sm:p-6 md:p-8 lg:h-[100dvh] lg:overflow-hidden">
      <main className="mx-auto grid w-full max-w-[1040px] grid-cols-1 overflow-hidden rounded-[28px] bg-white shadow-xl lg:h-[min(600px,calc(100dvh-2.5rem))] lg:grid-cols-2">
        <section className="order-2 flex flex-col justify-center px-6 py-8 sm:px-10 lg:order-1 lg:px-12 xl:px-14">
          <div className="mx-auto w-full max-w-[360px]">
            <p className="mb-6 select-none font-display text-[22px] font-bold tracking-tight text-[#8CC63F]">
              LeleLemon
            </p>
            <div className="mb-6 text-center">
              <h1 className="text-3xl font-extrabold tracking-tight text-slate-900">
                Welcome back!
              </h1>
              <p className="mt-2 text-sm text-slate-500">
                {next
                  ? "Sign in to continue where you left off."
                  : "Pick up where you left off, and keep things moving."}
              </p>
            </div>
            <LoginForm next={safeNext(next)} />
          </div>
        </section>
        <section className="order-1 m-3 flex lg:order-2">
          <LoginMascot />
        </section>
      </main>
    </div>
  );
}

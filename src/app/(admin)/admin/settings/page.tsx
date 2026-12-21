import type { Metadata } from "next";
import { requireAdminPage } from "@/lib/auth";
import { AccountForm } from "./account-form";

export const metadata: Metadata = { title: "Settings · Lelelemon" };

// SCR-11 Admin Settings (credentials section; QR and shop name come in Phase 6).
export default async function SettingsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const user = await requireAdminPage({ allowForced: true });
  // The banner is display only; the guard itself uses the DB flag.
  const forced = user.mustChangePassword || (await searchParams).force === "1";
  return (
    <main className="mx-auto flex max-w-xl flex-col gap-6 p-4 sm:p-8">
      <h1 className="font-display text-[30px] font-semibold leading-tight text-text">Settings</h1>
      {forced && (
        <div
          role="status"
          className="rounded border border-line bg-option-hover px-4 py-3 text-sm text-text"
        >
          <strong className="block font-semibold">Change your password to continue</strong>
          You signed in with the default credentials. Set a new password before using the dashboard.
        </div>
      )}
      <section
        className="rounded border border-line bg-surface p-6"
        aria-labelledby="account-heading"
      >
        <h2 id="account-heading" className="mb-4 font-display text-[22px] font-semibold text-text">
          Account
        </h2>
        <AccountForm username={user.username} />
      </section>
    </main>
  );
}

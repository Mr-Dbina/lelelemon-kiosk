import Link from "next/link";
import { requireAdminPage } from "@/lib/auth";
import { LogoutButton } from "./logout-button";

// Placeholder for SCR-7 (Phase 6) so login and FLOW-6 have a working target.
export default async function AdminHomePage() {
  const user = await requireAdminPage();
  return (
    <main className="mx-auto flex max-w-xl flex-col gap-4 p-4 sm:p-8">
      <h1 className="font-display text-[30px] font-semibold leading-tight text-text">Dashboard</h1>
      <p className="text-sm text-text-2">
        Signed in as {user.username}. The dashboard comes in Phase 6.
      </p>
      <div className="flex gap-3">
        <Link
          href="/admin/settings"
          className="inline-flex h-10 items-center rounded border border-field-line px-4 text-sm text-text hover:bg-raised"
        >
          Settings
        </Link>
        <LogoutButton />
      </div>
    </main>
  );
}

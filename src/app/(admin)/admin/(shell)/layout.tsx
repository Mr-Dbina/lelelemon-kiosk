import type { ReactNode } from "react";
import { AdminShell } from "@/components/admin/admin-shell";
import { requireAdminPage } from "@/lib/auth";

// Shell for every signed-in admin page (not /admin/login). While a password change is pending the
// nav is hidden; each page still runs its own guard.
export default async function AdminShellLayout({ children }: { children: ReactNode }) {
  const user = await requireAdminPage({ allowForced: true });
  return <AdminShell forced={user.mustChangePassword}>{children}</AdminShell>;
}

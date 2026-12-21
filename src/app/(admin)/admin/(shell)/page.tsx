import type { Metadata } from "next";
import { Dashboard } from "@/components/admin/dashboard";
import { requireAdminPage } from "@/lib/auth";

export const metadata: Metadata = { title: "Dashboard · Lelelemon" };

// SCR-7 Admin Dashboard.
export default async function AdminHomePage() {
  await requireAdminPage();
  return <Dashboard />;
}

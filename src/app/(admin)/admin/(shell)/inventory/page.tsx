import type { Metadata } from "next";
import { Inventory } from "@/components/admin/inventory";
import { requireAdminPage } from "@/lib/auth";

export const metadata: Metadata = { title: "Inventory · Lelelemon" };

// SCR-8 Admin Inventory. ?highlight=<ingredientId> comes from the dashboard restock list (FLOW-4).
export default async function InventoryPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  await requireAdminPage();
  const { highlight } = await searchParams;
  return <Inventory highlight={typeof highlight === "string" ? highlight : undefined} />;
}

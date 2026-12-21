import type { Metadata } from "next";
import { Prices } from "@/components/admin/prices";
import { requireAdminPage } from "@/lib/auth";

export const metadata: Metadata = { title: "Prices · Lelelemon" };

// SCR-9 Admin Prices.
export default async function PricesPage() {
  await requireAdminPage();
  return <Prices />;
}

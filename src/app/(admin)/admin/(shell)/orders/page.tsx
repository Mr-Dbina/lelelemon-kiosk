import type { Metadata } from "next";
import { Orders } from "@/components/admin/orders";
import { requireAdminPage } from "@/lib/auth";

export const metadata: Metadata = { title: "Orders · Lelelemon" };

// SCR-10 Admin Orders.
export default async function OrdersPage() {
  await requireAdminPage();
  return <Orders />;
}

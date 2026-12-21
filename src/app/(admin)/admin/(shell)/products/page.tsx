import type { Metadata } from "next";
import { Products } from "@/components/admin/products";
import { requireAdminPage } from "@/lib/auth";

export const metadata: Metadata = { title: "Products · Lelelemon" };

// Admin Products: sizes, prices and recipes.
export default async function ProductsPage() {
  await requireAdminPage();
  return <Products />;
}

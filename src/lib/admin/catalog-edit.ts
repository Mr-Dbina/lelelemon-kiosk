import type { Prisma } from "@prisma/client";

// Shared by the admin catalog editors (ingredients, products).

/** "Honey Lemon!" -> "honey-lemon"; max 80 chars to fit the slug columns. */
export function slugify(name: string): string {
  return (
    name
      .normalize("NFKD")
      .replace(/[\u0300-\u036f]/g, "")
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 80)
      .replace(/-+$/, "") || "item"
  );
}

/** API-2 sends the catalog only when its version moves: every catalog edit bumps it in the same transaction. */
export const bumpCatalogVersion = (tx: Prisma.TransactionClient) =>
  tx.settings.update({ where: { id: 1 }, data: { catalogVersion: { increment: 1 } } });

import type { Prisma } from "@prisma/client";

/** A photo is unavailable when it's flagged out of stock or its tracked stock has run out. */
export function isVariantOutOfStock(img: { outOfStock: boolean; stockQty: number | null }) {
  return img.outOfStock || (img.stockQty != null && img.stockQty <= 0);
}

/**
 * Gives a cancelled order's per-photo stock back. Only photos that still
 * exist and still track stock are touched. Call inside the same transaction
 * that marks the order(s) CANCELLED.
 */
export async function restoreVariantStock(tx: Prisma.TransactionClient, orderIds: string[]) {
  if (orderIds.length === 0) return;
  const items = await tx.orderItem.findMany({
    where: { orderId: { in: orderIds }, variantId: { not: null } },
    select: { variantId: true, quantity: true },
  });
  const totals = new Map<string, number>();
  for (const it of items) totals.set(it.variantId!, (totals.get(it.variantId!) ?? 0) + it.quantity);
  for (const [id, qty] of totals) {
    await tx.productImage.updateMany({
      where: { id, stockQty: { not: null } },
      data: { stockQty: { increment: qty } },
    });
  }
}

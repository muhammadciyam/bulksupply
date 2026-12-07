import { prisma } from "@/lib/prisma";
import { restoreVariantStock } from "@/lib/variant-stock";

// Lazily evaluated: this app has no background job runner, so overdue
// orders are cancelled the next time anyone loads an orders list rather
// than at the exact deadline instant. Called from the admin/customer
// orders pages and the admin dashboard.
export async function expireOverduePayments() {
  const overdue = await prisma.order.findMany({
    where: {
      status: "PAYMENT_PROCESSING",
      paymentDeadline: { lt: new Date() },
      paymentSlip: null,
    },
    select: { id: true },
  });

  if (overdue.length === 0) return;

  await prisma.$transaction(async (tx) => {
    for (const o of overdue) {
      // Guarded update: skip an order another request already cancelled, so stock is never returned twice.
      const res = await tx.order.updateMany({
        where: { id: o.id, status: "PAYMENT_PROCESSING" },
        data: { status: "CANCELLED" },
      });
      if (res.count === 0) continue;
      await tx.orderStatusHistory.create({
        data: {
          orderId: o.id,
          status: "CANCELLED",
          changedBy: "System (auto-cancel — no payment slip uploaded in time)",
        },
      });
      await restoreVariantStock(tx, [o.id]);
    }
  });
  // No cache invalidation here: this runs during page renders, where Next
  // forbids revalidateTag. The storefront product cache refreshes within 60s.
}

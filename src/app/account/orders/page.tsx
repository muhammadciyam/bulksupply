import { redirect } from "next/navigation";
import { auth } from "@/auth";
import { prisma } from "@/lib/prisma";
import { AccountHeader } from "@/components/AccountHeader";
import { expireOverduePayments } from "@/lib/auto-cancel";
import { OrdersView } from "./OrdersView";
import { getPaypalPublicConfig } from "@/lib/paypal";
import { orderTotal } from "@/lib/tax";

export default async function OrdersPage() {
  const session = await auth();
  if (!session?.user) redirect("/");

  await expireOverduePayments();

  const orders = await prisma.order.findMany({
    where: { userId: session.user.id },
    orderBy: { createdAt: "desc" },
    include: {
      items: { include: { product: true } },
      invoice: true,
      delivery: true,
      paymentSlip: true,
      user: true,
    },
  });

  const paypal = await getPaypalPublicConfig();

  const serialized = orders.map((o) => ({
    id: o.id,
    total: orderTotal(o),
    orderNumber: o.orderNumber,
    status: o.status,
    deliveryMethod: o.deliveryMethod,
    customerReference: o.customerReference,
    createdAt: o.createdAt.toISOString(),
    createdBy: `${o.user.firstName} ${o.user.lastName}`,
    contactNumber: o.user.phone,
    items: o.items.map((it) => ({
      id: it.id,
      name: it.product.name,
      sku: it.product.sku,
      variantLabel: it.variantLabel,
      unitLabel: it.unitLabel,
      quantity: it.quantity,
      amount: it.amount,
    })),
    invoice: o.invoice
      ? { referenceNo: o.invoice.referenceNo, amount: o.invoice.amount }
      : null,
    delivery: o.delivery
      ? {
          location: o.delivery.location,
          addressDetails: o.delivery.addressDetails,
          addressLocation: o.delivery.addressLocation,
        }
      : null,
    paymentSlip: o.paymentSlip
      ? {
          fileName: o.paymentSlip.fileName,
          status: o.paymentSlip.status,
          rejectionReason: o.paymentSlip.rejectionReason,
          method: o.paymentSlip.method,
        }
      : null,
  }));

  return (
    <div className="flex flex-col min-h-screen bg-gray-50 pb-16 md:pb-0">
      <AccountHeader />
      <main className="max-w-6xl mx-auto w-full px-4 py-8 flex-1">
        <OrdersView orders={serialized} paypal={paypal} />
      </main>
    </div>
  );
}

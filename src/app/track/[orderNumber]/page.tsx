import type { Metadata } from "next";
import Link from "next/link";
import Image from "next/image";
import { CheckCircle2, Circle, XCircle, Truck, Store, Clock } from "lucide-react";
import { Header } from "@/components/Header";
import { BankDetailsCard } from "@/components/BankDetailsCard";
import { PaymentSlipUpload } from "@/app/account/orders/PaymentSlipUpload";
import { prisma } from "@/lib/prisma";
import { tokenMatches } from "@/lib/checkout-contact";
import { getBankDetails } from "@/lib/payment-info";
import { expireOverduePayments } from "@/lib/auto-cancel";
import { ORDER_STEPS, ORDER_STATUS_LABEL, formatDate, formatMVR } from "@/lib/format";

export const metadata: Metadata = { title: "Track your order", robots: { index: false, follow: false } };

// Public order page reached through the secret link given at checkout: lets
// guests follow their order and upload a payment slip without an account.
export default async function TrackOrderPage({
  params,
  searchParams,
}: {
  params: Promise<{ orderNumber: string }>;
  searchParams: Promise<{ t?: string }>;
}) {
  const [{ orderNumber }, { t }] = await Promise.all([params, searchParams]);

  await expireOverduePayments();
  const order = await prisma.order.findUnique({
    where: { orderNumber },
    include: {
      items: { include: { product: { select: { name: true } } } },
      paymentSlip: true,
      delivery: true,
      history: { orderBy: { changedAt: "asc" } },
    },
  });

  if (!order || !tokenMatches(order.trackingToken, t)) {
    return (
      <Shell>
        <div className="bg-white border border-gray-200 rounded-lg p-10 text-center">
          <p className="font-semibold text-brand-navy">This tracking link isn&apos;t valid.</p>
          <p className="text-sm text-gray-500 mt-1">Please use the full link you were given when you placed the order.</p>
          <Link href="/" className="inline-block mt-4 text-sm text-brand-green font-medium hover:underline">
            Back to shop
          </Link>
        </div>
      </Shell>
    );
  }

  const total = order.items.reduce((s, it) => s + it.amount, 0);
  const cancelled = order.status === "CANCELLED";
  const currentStep = ORDER_STEPS.findIndex((s) => s.key === order.status);
  const reached = new Set(order.history.map((h) => h.status));
  const awaitingPayment = order.status === "PAYMENT_PROCESSING" && order.paymentSlip?.status !== "VERIFIED";
  const bank = awaitingPayment ? await getBankDetails() : null;

  return (
    <Shell>
      <div className="flex flex-wrap items-end justify-between gap-2 mb-4">
        <div>
          <h1 className="text-xl font-bold text-brand-navy">Order #{order.orderNumber}</h1>
          <p className="text-xs text-gray-400">Placed {formatDate(order.createdAt)}</p>
        </div>
        <span
          className={`rounded-full px-3 py-1 text-xs font-semibold ${
            cancelled ? "bg-red-50 text-brand-red" : "bg-brand-green/10 text-brand-green"
          }`}
        >
          {ORDER_STATUS_LABEL[order.status]}
        </span>
      </div>

      <div className="grid gap-4 lg:grid-cols-[1fr_340px] items-start">
        <div className="space-y-4">
          {/* Progress */}
          <section className="bg-white border border-gray-200 rounded-lg p-4 sm:p-5">
            <h2 className="text-sm font-semibold text-gray-800 mb-3">Progress</h2>
            {cancelled ? (
              <p className="flex items-center gap-2 text-sm text-brand-red">
                <XCircle size={16} /> This order was cancelled.
              </p>
            ) : (
              <ol className="space-y-2">
                {ORDER_STEPS.map((step, i) => {
                  const done = i <= currentStep || reached.has(step.key);
                  return (
                    <li key={step.key} className="flex items-center gap-2 text-sm">
                      {done ? (
                        <CheckCircle2 size={16} className="text-brand-green shrink-0" />
                      ) : (
                        <Circle size={16} className="text-gray-300 shrink-0" />
                      )}
                      <span className={i === currentStep ? "font-semibold text-brand-navy" : done ? "text-gray-700" : "text-gray-400"}>
                        {step.label}
                      </span>
                    </li>
                  );
                })}
              </ol>
            )}
          </section>

          {/* Payment */}
          {!cancelled && (
            <section className="bg-white border border-gray-200 rounded-lg p-4 sm:p-5 space-y-3">
              <h2 className="text-sm font-semibold text-gray-800">Payment</h2>
              {awaitingPayment ? (
                <>
                  {!order.paymentSlip && order.paymentDeadline && (
                    <p className="flex items-center gap-2 rounded-md bg-amber-50 px-3 py-2 text-xs text-amber-700">
                      <Clock size={14} /> Please upload your slip by {formatDate(order.paymentDeadline)}, or the order will be
                      cancelled.
                    </p>
                  )}
                  {order.paymentSlip?.status !== "PENDING" && (
                    <BankDetailsCard bank={bank} amount={total} reference={`Order ${order.orderNumber}`} />
                  )}
                  <PaymentSlipUpload
                    orderId={order.id}
                    token={t}
                    slip={
                      order.paymentSlip
                        ? {
                            fileName: order.paymentSlip.fileName,
                            status: order.paymentSlip.status,
                            rejectionReason: order.paymentSlip.rejectionReason,
                          }
                        : null
                    }
                  />
                </>
              ) : order.paymentSlip?.status === "VERIFIED" ? (
                <p className="flex items-center gap-2 text-sm text-brand-green">
                  <CheckCircle2 size={16} /> Payment received and verified. Thank you!
                </p>
              ) : (
                <p className="text-sm text-gray-500">
                  We&apos;re confirming your order. Once it&apos;s confirmed you can upload your payment slip here.
                </p>
              )}
            </section>
          )}

          {/* Items */}
          <section className="bg-white border border-gray-200 rounded-lg">
            <h2 className="text-sm font-semibold text-gray-800 px-4 sm:px-5 pt-4">Items</h2>
            <div className="divide-y divide-gray-100">
              {order.items.map((it) => (
                <div key={it.id} className="flex items-center gap-3 px-4 sm:px-5 py-3">
                  {it.variantImageUrl && (
                    <div className="relative h-10 w-10 rounded border border-gray-100 overflow-hidden shrink-0">
                      <Image src={it.variantImageUrl} alt="" fill sizes="40px" className="object-cover" />
                    </div>
                  )}
                  <div className="flex-1 min-w-0">
                    <p className="text-sm text-gray-800 truncate">
                      {it.product.name}
                      {it.variantLabel ? ` (${it.variantLabel})` : ""}
                    </p>
                    <p className="text-[11px] text-gray-400">
                      {it.quantity} × {it.unitLabel} @ MVR {formatMVR(it.unitPrice)}
                    </p>
                  </div>
                  <p className="text-sm font-semibold text-gray-700">MVR {formatMVR(it.amount)}</p>
                </div>
              ))}
            </div>
            <div className="flex items-center justify-between border-t border-gray-100 px-4 sm:px-5 py-3">
              <span className="text-sm text-gray-500">Total</span>
              <span className="text-lg font-bold text-brand-navy">MVR {formatMVR(total)}</span>
            </div>
          </section>
        </div>

        {/* Details */}
        <aside className="bg-white border border-gray-200 rounded-lg p-4 sm:p-5 space-y-3 text-sm">
          <div>
            <p className="text-xs text-gray-400">Contact</p>
            <p className="text-gray-800">{order.contactName}</p>
            <p className="text-gray-600 text-xs">{order.contactPhone}</p>
            <p className="text-gray-600 text-xs break-all">{order.contactEmail}</p>
          </div>
          <div>
            <p className="text-xs text-gray-400">{order.deliveryMethod === "pickup" ? "Collection" : "Delivery"}</p>
            {order.deliveryMethod === "pickup" ? (
              <p className="flex items-center gap-1.5 text-gray-800">
                <Store size={14} /> Pick up from our store
              </p>
            ) : (
              <p className="flex items-start gap-1.5 text-gray-800">
                <Truck size={14} className="mt-0.5 shrink-0" />
                <span>
                  {order.delivery?.location ?? "-"}
                  {order.delivery?.addressDetails ? `, ${order.delivery.addressDetails}` : ""}
                </span>
              </p>
            )}
          </div>
          {order.customerReference && (
            <div>
              <p className="text-xs text-gray-400">Note</p>
              <p className="text-gray-700">{order.customerReference}</p>
            </div>
          )}
          <p className="border-t border-gray-100 pt-3 text-[11px] text-gray-400">
            Keep this link private. Anyone with it can see this order and upload a slip.
          </p>
        </aside>
      </div>
    </Shell>
  );
}

function Shell({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex flex-col min-h-screen pb-16 md:pb-0">
      <Header />
      <main className="max-w-5xl mx-auto w-full px-4 py-8 flex-1">{children}</main>
    </div>
  );
}

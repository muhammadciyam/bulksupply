import type { Metadata } from "next";
import Link from "next/link";
import Image from "next/image";
import { CheckCircle2, Circle, XCircle, Truck, Store, Clock, FileText, Download } from "lucide-react";
import { Header } from "@/components/Header";
import { BankDetailsCard } from "@/components/BankDetailsCard";
import { PayOnlineCard } from "@/components/PayOnlineCard";
import { getPaypalPublicConfig } from "@/lib/paypal";
import { orderTotal } from "@/lib/tax";
import { PaymentSlipUpload } from "@/app/account/orders/PaymentSlipUpload";
import { prisma } from "@/lib/prisma";
import { tokenMatches } from "@/lib/checkout-contact";
import { getBankDetails } from "@/lib/payment-info";
import { expireOverduePayments } from "@/lib/auto-cancel";
import { ORDER_STEPS, ORDER_STATUS_LABEL, formatDate, formatMVR } from "@/lib/format";
import { canViewInvoice, orderPhones, unlockedPhone } from "@/lib/invoice-access";
import { trackingPath } from "@/lib/checkout-contact";
import { InvoiceEmailForm, InvoicePhoneForm } from "./InvoiceAccessForms";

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
      invoice: true,
      user: { select: { phone: true } },
      history: { orderBy: { changedAt: "asc" } },
    },
  });

  if (!order || !tokenMatches(order.trackingToken, t)) {
    return (
      <Shell>
        <div className="bg-white border border-gray-200 rounded-lg p-10 text-center">
          <p className="font-semibold text-brand-navy">This tracking link isn&apos;t valid.</p>
          <p className="text-sm text-gray-500 mt-1">
            You can still find your order with its number and the email or phone you used at checkout.
          </p>
          <div className="mt-4 flex justify-center gap-4 text-sm font-medium">
            <Link href={`/track?order=${encodeURIComponent(orderNumber)}`} className="text-brand-green hover:underline">
              Find my order
            </Link>
            <Link href="/" className="text-gray-500 hover:underline">
              Back to shop
            </Link>
          </div>
        </div>
      </Shell>
    );
  }

  const total = order.items.reduce((s, it) => s + it.amount, 0);
  const cancelled = order.status === "CANCELLED";
  const currentStep = ORDER_STEPS.findIndex((s) => s.key === order.status);
  const reached = new Set(order.history.map((h) => h.status));
  const awaitingPayment = order.status === "PAYMENT_PROCESSING" && order.paymentSlip?.status !== "VERIFIED";
  const [bank, paypal] = awaitingPayment ? await Promise.all([getBankDetails(), getPaypalPublicConfig()]) : [null, null];
  // A slip waiting for review (or a PayPal payment being checked) means nothing more to pay for now.
  const canPayOnline = !!paypal && order.paymentSlip?.status !== "PENDING";

  // Invoices: this order's after an email check, all of a phone's after a phone check.
  const invoiceUnlocked = !!order.invoice && (await canViewInvoice(order));
  const phone = await unlockedPhone();
  const phoneInvoices =
    phone && orderPhones(order).includes(phone)
      ? await prisma.order.findMany({
          where: { invoice: { isNot: null }, OR: [{ contactPhone: phone }, { user: { phone } }] },
          select: {
            id: true,
            orderNumber: true,
            createdAt: true,
            trackingToken: true,
            invoice: { select: { referenceNo: true, amount: true, issuedAt: true } },
          },
          orderBy: { createdAt: "desc" },
          take: 50,
        })
      : null;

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
                      <Clock size={14} /> Please pay by {formatDate(order.paymentDeadline)}, or the order will be cancelled.
                    </p>
                  )}
                  {canPayOnline && (
                    <>
                      <PayOnlineCard orderId={order.id} orderNumber={order.orderNumber} token={t} amountMvr={orderTotal(order)} config={paypal!} />
                      <p className="flex items-center gap-2 text-[11px] font-medium uppercase tracking-wide text-gray-400">
                        <span className="h-px flex-1 bg-gray-200" /> {paypal!.mode === "link" ? "then upload the receipt below, or pay by bank transfer" : "or pay by bank transfer"} <span className="h-px flex-1 bg-gray-200" />
                      </p>
                    </>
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
                  <CheckCircle2 size={16} />{" "}
                  {order.paymentSlip.method === "PAYPAL" ? "Paid online with PayPal. Thank you!" : "Payment received and verified. Thank you!"}
                </p>
              ) : (
                <p className="text-sm text-gray-500">
                  We&apos;re confirming your order. Once it&apos;s confirmed you can upload your payment slip here.
                </p>
              )}
            </section>
          )}

          {/* Invoice */}
          {!cancelled && (
            <section className="bg-white border border-gray-200 rounded-lg p-4 sm:p-5 space-y-3">
              <h2 className="flex items-center gap-2 text-sm font-semibold text-gray-800">
                <FileText size={16} className="text-brand-green" /> Invoice
              </h2>
              {!order.invoice ? (
                <p className="text-sm text-gray-500">Your invoice will be available here once your payment is verified.</p>
              ) : invoiceUnlocked ? (
                <Link
                  href={`/track/${order.orderNumber}/invoice?t=${t}`}
                  className="inline-flex items-center gap-1.5 bg-brand-green hover:bg-brand-green-dark text-white text-sm font-semibold px-4 py-2 rounded-md"
                >
                  <Download size={15} /> View / download invoice
                </Link>
              ) : (
                <InvoiceEmailForm orderNumber={order.orderNumber} token={t!} />
              )}
            </section>
          )}

          {/* All invoices for this phone number */}
          <section id="invoices" className="bg-white border border-gray-200 rounded-lg p-4 sm:p-5 space-y-3 scroll-mt-24">
            <h2 className="text-sm font-semibold text-gray-800">All my invoices</h2>
            {phoneInvoices ? (
              phoneInvoices.length === 0 ? (
                <p className="text-sm text-gray-500">There are no invoices for {phone} yet.</p>
              ) : (
                <>
                  <p className="text-xs text-gray-500">
                    Invoices for <span className="font-semibold text-gray-700">{phone}</span>
                  </p>
                  <ul className="divide-y divide-gray-100 border border-gray-100 rounded-md">
                    {phoneInvoices.map((o) => (
                      <li key={o.id} className="flex items-center gap-3 px-3 py-2.5 text-sm">
                        <div className="flex-1 min-w-0">
                          <p className="font-medium text-gray-800">
                            Order #{o.orderNumber}
                            {o.id === order.id && <span className="ml-1.5 text-[11px] font-normal text-gray-400">(this order)</span>}
                          </p>
                          <p className="text-[11px] text-gray-400">
                            Invoice {o.invoice!.referenceNo} · {formatDate(o.invoice!.issuedAt)}
                          </p>
                        </div>
                        <span className="text-sm font-semibold text-gray-700">MVR {formatMVR(o.invoice!.amount)}</span>
                        <Link
                          href={
                            o.trackingToken
                              ? `/track/${o.orderNumber}/invoice?t=${o.trackingToken}`
                              : `/track/${o.orderNumber}/invoice`
                          }
                          className="inline-flex items-center gap-1 rounded border border-gray-300 px-2 py-1 text-xs font-semibold text-gray-700 hover:text-brand-green"
                        >
                          <Download size={12} /> Invoice
                        </Link>
                      </li>
                    ))}
                  </ul>
                </>
              )
            ) : (
              <InvoicePhoneForm orderNumber={order.orderNumber} token={t!} />
            )}
          </section>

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

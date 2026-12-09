import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { Header } from "@/components/Header";
import { InvoiceDocument, loadInvoiceData } from "@/components/InvoiceDocument";
import { canViewInvoice } from "@/lib/invoice-access";
import { trackingPath } from "@/lib/checkout-contact";

export const metadata: Metadata = { title: "Invoice", robots: { index: false, follow: false } };

// Invoice for customers without an account: opens only after the email (this
// order) or phone (all that number's orders) check on a tracking page.
export default async function TrackInvoicePage({
  params,
  searchParams,
}: {
  params: Promise<{ orderNumber: string }>;
  searchParams: Promise<{ t?: string }>;
}) {
  const [{ orderNumber }, { t }] = await Promise.all([params, searchParams]);
  const { order, business, gstPercent } = await loadInvoiceData({ orderNumber });

  if (!order || !order.invoice || !(await canViewInvoice(order))) {
    const back = t ? trackingPath(orderNumber, t) : `/track?order=${encodeURIComponent(orderNumber)}`;
    return (
      <div className="flex flex-col min-h-screen">
        <Header />
        <main className="max-w-md mx-auto w-full px-4 py-10 flex-1">
          <div className="bg-white border border-gray-200 rounded-lg p-8 text-center">
            <p className="font-semibold text-brand-navy">This invoice isn&apos;t available.</p>
            <p className="text-sm text-gray-500 mt-1">
              Open your order&apos;s tracking page and enter your email or phone number to view it. Access lasts one hour.
            </p>
            <Link href={back} className="inline-block mt-4 text-sm text-brand-green font-medium hover:underline">
              Go to order tracking
            </Link>
          </div>
        </main>
      </div>
    );
  }

  const backHref = t ? trackingPath(order.orderNumber, t) : order.trackingToken ? trackingPath(order.orderNumber, order.trackingToken) : "/track";
  return (
    <InvoiceDocument
      order={{ ...order, invoice: order.invoice }}
      business={business}
      gstPercent={gstPercent}
      backLink={
        <Link href={backHref} className="inline-flex items-center gap-1.5 text-sm text-gray-600 hover:text-brand-green">
          <ArrowLeft size={15} /> Back to order
        </Link>
      }
    />
  );
}

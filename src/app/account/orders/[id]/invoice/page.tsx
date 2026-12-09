import { notFound, redirect } from "next/navigation";
import { auth } from "@/auth";
import { canVerifyPayment } from "@/lib/roles";
import { InvoiceDocument, loadInvoiceData } from "@/components/InvoiceDocument";

export default async function InvoicePage({ params }: { params: Promise<{ id: string }> }) {
  const session = await auth();
  if (!session?.user) redirect("/");

  const { id } = await params;
  const { order, business, gstPercent } = await loadInvoiceData({ id });
  if (!order || !order.invoice) notFound();

  const isOwner = order.userId === session.user.id;
  if (!isOwner && !canVerifyPayment(session.user.role)) notFound();

  return <InvoiceDocument order={{ ...order, invoice: order.invoice }} business={business} gstPercent={gstPercent} />;
}

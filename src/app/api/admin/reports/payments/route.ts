import { auth } from "@/auth";
import { canVerifyPayment } from "@/lib/roles";
import { csvResponse, getPaymentSlips, resolveRange, toCsv, toDateInput } from "@/lib/reports";

export async function GET(req: Request) {
  const session = await auth();
  if (!canVerifyPayment(session?.user?.role)) return Response.json({ error: "Forbidden" }, { status: 403 });

  const sp = new URL(req.url).searchParams;
  const get = (k: string) => sp.get(k) ?? undefined;
  const range = resolveRange({ range: get("range"), from: get("from"), to: get("to") }, "all");
  const { rows } = await getPaymentSlips({ status: get("status") ?? "all", source: get("source"), q: get("q"), range });

  const csv = toCsv(
    ["Order #", "Customer", "Phone", "Business account", "Amount (MVR)", "Slip status", "Uploaded by", "Upload attempt", "Uploaded", "Verified at", "Verified by", "Rejection reason", "Invoice ref", "File"],
    rows.map((r) => [
      r.orderNumber,
      r.customer,
      r.phone,
      r.account,
      r.amount.toFixed(2),
      r.status,
      r.source,
      r.attempt,
      r.uploadedAt.toISOString(),
      r.verifiedAt?.toISOString(),
      r.verifiedBy,
      r.rejectionReason,
      r.invoiceRef,
      r.fileName,
    ]),
  );
  return csvResponse(`payment-slips-${toDateInput(new Date())}.csv`, csv);
}

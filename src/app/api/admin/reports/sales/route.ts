import { auth } from "@/auth";
import { ORDER_STATUS_LABEL } from "@/lib/format";
import { csvResponse, getSalesReport, resolveRange, toCsv, toDateInput } from "@/lib/reports";

export async function GET(req: Request) {
  const session = await auth();
  if (session?.user?.role !== "ADMIN") return Response.json({ error: "Forbidden" }, { status: 403 });

  const sp = new URL(req.url).searchParams;
  const range = resolveRange({ range: sp.get("range") ?? undefined, from: sp.get("from") ?? undefined, to: sp.get("to") ?? undefined });
  const r = await getSalesReport(range);

  const csv = toCsv(
    ["Order #", "Date", "Customer", "Business account", "Status", "Items", "Total (MVR)", "Payment slip", "Invoice ref"],
    r.orders.map((o) => [
      o.orderNumber,
      o.createdAt.toISOString(),
      o.customer,
      o.account,
      ORDER_STATUS_LABEL[o.status] ?? o.status,
      o.items,
      o.total.toFixed(2),
      o.slipStatus,
      o.invoiceRef,
    ]),
  );
  const start = range.start ? toDateInput(range.start) : "all";
  return csvResponse(`sales-${start}-to-${toDateInput(new Date(range.end.getTime() - 1))}.csv`, csv);
}

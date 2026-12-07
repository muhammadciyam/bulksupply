import Link from "next/link";
import { redirect } from "next/navigation";
import { auth } from "@/auth";
import { formatDate, formatMVR, ORDER_STATUS_LABEL } from "@/lib/format";
import { getSalesReport, resolveRange } from "@/lib/reports";
import { Card, ColumnChart, ExportButton, Kpi, RangeFilter, ShareBars, pctChange } from "../ReportUI";
import { PrintButton } from "../PrintButton";

export default async function SalesReportPage({
  searchParams,
}: {
  searchParams: Promise<{ range?: string; from?: string; to?: string }>;
}) {
  const session = await auth();
  if (!session?.user) redirect("/admin/login");
  if (session.user.role !== "ADMIN") redirect("/admin");

  const params = await searchParams;
  const range = resolveRange(params);
  const r = await getSalesReport(range);

  const exportParams = new URLSearchParams(
    Object.entries(params).filter(([, v]) => typeof v === "string") as [string, string][],
  ).toString();
  const unpaid = r.revenue - r.collected;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-brand-navy">Sales Report</h1>
          <p className="text-xs text-gray-500">{range.label} · excludes cancelled orders unless stated</p>
        </div>
        <div className="flex gap-2 print:hidden">
          <ExportButton href={`/api/admin/reports/sales?${exportParams}`} />
          <PrintButton />
        </div>
      </div>

      <div className="print:hidden">
        <RangeFilter basePath="/admin/reports/sales" range={range} showAllTime />
      </div>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Kpi
          label="Gross sales"
          value={`MVR ${formatMVR(r.revenue)}`}
          trend={pctChange(r.revenue, r.previousRevenue)}
          sub={pctChange(r.revenue, r.previousRevenue) != null ? "vs previous period" : undefined}
          tone="good"
        />
        <Kpi label="Orders" value={String(r.orderCount)} sub={`${r.unitsSold.toLocaleString()} units sold`} />
        <Kpi label="Avg. order value" value={`MVR ${formatMVR(r.avgOrderValue)}`} />
        <Kpi
          label="Gross profit"
          value={`MVR ${formatMVR(r.grossProfit)}`}
          sub={
            r.marginPct != null
              ? `${r.marginPct.toFixed(1)}% margin${r.costCoveragePct < 99.5 ? ` · cost known for ${r.costCoveragePct.toFixed(0)}% of sales` : ""}`
              : "No cost prices set"
          }
          tone={r.grossProfit < 0 ? "bad" : "default"}
        />
        <Kpi label="Invoiced" value={`MVR ${formatMVR(r.invoiced)}`} sub="invoices issued" />
        <Kpi label="Payment verified" value={`MVR ${formatMVR(r.collected)}`} sub="slip verified" tone="good" />
        <Kpi
          label="Not yet paid"
          value={`MVR ${formatMVR(unpaid)}`}
          sub="no verified slip"
          tone={unpaid > 0 ? "warn" : "default"}
        />
        <Kpi
          label="Cancelled"
          value={String(r.cancelledCount)}
          sub={`MVR ${formatMVR(r.cancelledValue)} lost`}
          tone={r.cancelledCount > 0 ? "bad" : "default"}
        />
      </div>

      <Card title={r.monthly ? "Sales by month" : "Sales by day"}>
        <ColumnChart
          valueLabel="Sales (MVR)"
          data={r.buckets.map((b) => ({
            key: b.key,
            label: b.label,
            value: b.revenue,
            detail: `${b.orders} order${b.orders === 1 ? "" : "s"}`,
          }))}
        />
      </Card>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <Card title="Sales by category">
          <ShareBars
            rows={r.categories.map((c) => ({ label: c.name, value: c.revenue, sub: `${c.qty.toLocaleString()} units` }))}
          />
        </Card>

        <Card title="Top customers">
          {r.topCustomers.length === 0 ? (
            <p className="text-xs text-gray-400">No sales in this period.</p>
          ) : (
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-gray-100 text-left text-xs text-gray-400">
                  <th className="py-2 font-normal">Customer</th>
                  <th className="py-2 text-right font-normal">Orders</th>
                  <th className="py-2 text-right font-normal">Sales</th>
                </tr>
              </thead>
              <tbody>
                {r.topCustomers.slice(0, 10).map((c) => (
                  <tr key={c.name + c.sub} className="border-b border-gray-50 last:border-0">
                    <td className="py-2">
                      <p className="text-gray-800">{c.name}</p>
                      {c.sub && <p className="text-[11px] text-gray-400">{c.sub}</p>}
                    </td>
                    <td className="py-2 text-right text-gray-600">{c.orders}</td>
                    <td className="py-2 text-right whitespace-nowrap text-gray-800">MVR {formatMVR(c.revenue)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </Card>
      </div>

      <Card title="Top products">
        {r.topProducts.length === 0 ? (
          <p className="text-xs text-gray-400">No sales in this period.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-gray-100 text-left text-xs text-gray-400">
                  <th className="py-2 pr-3 font-normal">#</th>
                  <th className="py-2 pr-3 font-normal">Product</th>
                  <th className="py-2 pr-3 text-right font-normal">Qty</th>
                  <th className="py-2 pr-3 text-right font-normal">Sales</th>
                  <th className="py-2 pr-3 text-right font-normal">Profit</th>
                  <th className="py-2 text-right font-normal">Share</th>
                </tr>
              </thead>
              <tbody>
                {r.topProducts.slice(0, 15).map((p, i) => (
                  <tr key={p.sku} className="border-b border-gray-50 last:border-0">
                    <td className="py-2 pr-3 text-xs text-gray-400">{i + 1}</td>
                    <td className="py-2 pr-3">
                      <p className="text-gray-800">{p.name}</p>
                      <p className="text-[11px] text-gray-400">{p.sku}</p>
                    </td>
                    <td className="py-2 pr-3 text-right text-gray-600">{p.qty.toLocaleString()}</td>
                    <td className="py-2 pr-3 text-right whitespace-nowrap text-gray-800">MVR {formatMVR(p.revenue)}</td>
                    <td
                      className={`py-2 pr-3 text-right whitespace-nowrap ${
                        p.profit == null ? "text-gray-300" : p.profit < 0 ? "text-brand-red" : "text-gray-700"
                      }`}
                      title={p.profit == null ? "Cost price missing for one or more units" : undefined}
                    >
                      {p.profit == null ? "—" : `MVR ${formatMVR(p.profit)}`}
                    </td>
                    <td className="py-2 text-right text-xs text-gray-500">
                      {r.revenue > 0 ? ((p.revenue / r.revenue) * 100).toFixed(1) : "0.0"}%
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        <Card title="Orders by status">
          <ShareBars
            format={(n) => `${n}`}
            rows={r.statusCounts
              .sort((a, b) => b.count - a.count)
              .map((s) => ({ label: ORDER_STATUS_LABEL[s.status] ?? s.status, value: s.count }))}
          />
        </Card>

        <Card title={`Orders in period (${r.orders.length})`} className="lg:col-span-2">
          <div className="max-h-96 overflow-auto">
            <table className="w-full text-sm">
              <thead className="sticky top-0 bg-white">
                <tr className="border-b border-gray-100 text-left text-xs text-gray-400">
                  <th className="py-2 pr-3 font-normal">Order</th>
                  <th className="py-2 pr-3 font-normal">Customer</th>
                  <th className="py-2 pr-3 font-normal">Status</th>
                  <th className="py-2 text-right font-normal">Total</th>
                </tr>
              </thead>
              <tbody>
                {[...r.orders].reverse().map((o) => (
                  <tr key={o.id} className="border-b border-gray-50 last:border-0 hover:bg-gray-50">
                    <td className="py-2 pr-3">
                      <Link href={`/admin/orders/${o.id}`} className="font-medium text-gray-800 hover:text-brand-green">
                        #{o.orderNumber}
                      </Link>
                      <p className="text-[11px] text-gray-400">{formatDate(o.createdAt)}</p>
                    </td>
                    <td className="py-2 pr-3">
                      <p className="text-gray-700">{o.account ?? o.customer}</p>
                    </td>
                    <td className="py-2 pr-3 text-xs text-gray-600">
                      {ORDER_STATUS_LABEL[o.status]}
                      {o.invoiceRef && <p className="text-[11px] text-gray-400">Inv {o.invoiceRef}</p>}
                    </td>
                    <td
                      className={`py-2 text-right whitespace-nowrap ${
                        o.status === "CANCELLED" ? "text-gray-400 line-through" : "text-gray-800"
                      }`}
                    >
                      MVR {formatMVR(o.total)}
                    </td>
                  </tr>
                ))}
                {r.orders.length === 0 && (
                  <tr>
                    <td colSpan={4} className="py-6 text-center text-xs text-gray-400">
                      No orders in this period.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </Card>
      </div>
    </div>
  );
}

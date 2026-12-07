import Link from "next/link";
import { redirect } from "next/navigation";
import { Search } from "lucide-react";
import { auth } from "@/auth";
import { canManageCatalog } from "@/lib/roles";
import { formatDate, formatMVR } from "@/lib/format";
import { COVER_TARGET_DAYS, VELOCITY_DAYS, getInventoryReport, type StockHealth } from "@/lib/reports";
import { Card, ExportButton, Kpi, ShareBars } from "../ReportUI";
import { PrintButton } from "../PrintButton";

const HEALTH: Record<StockHealth, { label: string; className: string }> = {
  OUT: { label: "Out of stock", className: "bg-red-100 text-red-700" },
  LOW: { label: "Low stock", className: "bg-amber-100 text-amber-700" },
  DEAD: { label: `No sales ${VELOCITY_DAYS}d`, className: "bg-gray-100 text-gray-600" },
  OK: { label: "Healthy", className: "bg-emerald-100 text-emerald-700" },
};

const FILTERS = [
  { key: "all", label: "All" },
  { key: "reorder", label: "Needs reorder" },
  { key: "OUT", label: "Out of stock" },
  { key: "LOW", label: "Low stock" },
  { key: "DEAD", label: "Slow / dead stock" },
] as const;

const SORTS = {
  name: "Name",
  value: "Stock value",
  sold: `Sold (${VELOCITY_DAYS}d)`,
  cover: "Days of cover",
} as const;

export default async function InventoryReportPage({
  searchParams,
}: {
  searchParams: Promise<{ filter?: string; q?: string; sort?: string }>;
}) {
  const session = await auth();
  if (!session?.user) redirect("/admin/login");
  if (!canManageCatalog(session.user.role)) redirect("/admin");

  const { filter = "all", q = "", sort = "name" } = await searchParams;
  const report = await getInventoryReport();
  const t = report.totals;

  const needle = q.trim().toLowerCase();
  let rows = report.rows.filter((r) => {
    if (needle && !`${r.name} ${r.sku} ${r.category}`.toLowerCase().includes(needle)) return false;
    if (filter === "reorder") return r.reorderQty > 0;
    if (filter === "OUT" || filter === "LOW" || filter === "DEAD") return r.health === filter;
    return true;
  });
  rows = [...rows].sort((a, b) => {
    if (sort === "value") return (b.costValue ?? 0) - (a.costValue ?? 0);
    if (sort === "sold") return b.sold30 - a.sold30;
    if (sort === "cover") return (a.daysOfCover ?? Infinity) - (b.daysOfCover ?? Infinity);
    return a.name.localeCompare(b.name);
  });

  const link = (patch: Record<string, string>) => {
    const p = new URLSearchParams({ filter, q, sort, ...patch });
    for (const [k, v] of [...p.entries()]) if (!v || (k === "filter" && v === "all") || (k === "sort" && v === "name")) p.delete(k);
    const s = p.toString();
    return `/admin/reports/inventory${s ? `?${s}` : ""}`;
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-brand-navy">Inventory Report</h1>
          <p className="text-xs text-gray-500">
            Stock on hand right now · sales velocity from the last {VELOCITY_DAYS} days
          </p>
        </div>
        <div className="flex gap-2 print:hidden">
          <ExportButton href="/api/admin/reports/inventory" />
          <PrintButton />
        </div>
      </div>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Kpi label="Stock value (cost)" value={`MVR ${formatMVR(t.costValue)}`} sub={`${t.units.toLocaleString()} units · ${t.skus} SKUs`} />
        <Kpi label="Stock value (retail)" value={`MVR ${formatMVR(t.retailValue)}`} tone="good" />
        <Kpi
          label="Potential profit"
          value={`MVR ${formatMVR(t.potentialProfit)}`}
          sub={t.missingCost > 0 ? `${t.missingCost} item(s) missing cost price` : "if all stock sells at list price"}
          tone={t.missingCost > 0 ? "warn" : "default"}
        />
        <Kpi
          label={`Purchases approved (${VELOCITY_DAYS}d)`}
          value={`MVR ${formatMVR(t.purchased30)}`}
          sub={`${t.purchaseCount30} invoice${t.purchaseCount30 === 1 ? "" : "s"}`}
        />
        <Kpi label="Out of stock" value={String(t.out)} tone={t.out > 0 ? "bad" : "default"} sub="items at zero" />
        <Kpi label="Low stock" value={String(t.low)} tone={t.low > 0 ? "warn" : "default"} sub="at or below threshold" />
        <Kpi
          label="Slow / dead stock"
          value={String(t.dead)}
          sub={`MVR ${formatMVR(t.deadValue)} tied up`}
          tone={t.dead > 0 ? "warn" : "default"}
        />
        <Kpi
          label="Needs reorder"
          value={String(report.rows.filter((r) => r.reorderQty > 0).length)}
          sub={`for ${COVER_TARGET_DAYS}-day cover`}
        />
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        <Card title="Stock value by category (cost)" className="lg:col-span-2">
          <ShareBars
            rows={report.categories.map((c) => ({
              label: c.name,
              value: c.costValue,
              sub: `${c.skus} SKU${c.skus === 1 ? "" : "s"} · ${c.qty.toLocaleString()} units · retail MVR ${formatMVR(c.retailValue)}`,
            }))}
          />
        </Card>

        <Card
          title="Recent stock movements"
          action={
            <Link href="/admin/inventory" className="text-xs font-medium text-brand-green">
              Adjust stock
            </Link>
          }
        >
          {report.adjustments.length === 0 ? (
            <p className="text-xs text-gray-400">No adjustments recorded yet.</p>
          ) : (
            <ul className="max-h-80 space-y-2 overflow-auto">
              {report.adjustments.map((a) => (
                <li key={a.id} className="flex items-start justify-between gap-3 border-b border-gray-50 pb-2 text-xs last:border-0">
                  <div className="min-w-0">
                    <p className="truncate font-medium text-gray-800">{a.product}</p>
                    <p className="truncate text-gray-400">{a.reason}</p>
                    <p className="text-[10px] text-gray-400">{formatDate(a.createdAt)}</p>
                  </div>
                  <span className={`shrink-0 font-semibold ${a.change >= 0 ? "text-green-700" : "text-brand-red"}`}>
                    {a.change >= 0 ? "+" : ""}
                    {a.change}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>

      <Card title={`Stock detail (${rows.length})`}>
        <div className="mb-4 flex flex-wrap items-center gap-3 print:hidden">
          <div className="flex flex-wrap gap-1.5">
            {FILTERS.map((f) => (
              <Link
                key={f.key}
                href={link({ filter: f.key })}
                className={`rounded-full border px-3 py-1 text-xs font-medium ${
                  filter === f.key
                    ? "border-brand-green bg-brand-green text-white"
                    : "border-gray-200 bg-white text-gray-600 hover:border-brand-green"
                }`}
              >
                {f.label}
              </Link>
            ))}
          </div>
          <form action="/admin/reports/inventory" className="ml-auto flex items-center gap-2">
            {filter !== "all" && <input type="hidden" name="filter" value={filter} />}
            <div className="relative">
              <Search size={14} className="absolute top-1/2 left-2 -translate-y-1/2 text-gray-400" />
              <input
                name="q"
                defaultValue={q}
                placeholder="Search product / SKU"
                className="w-48 rounded border border-gray-300 bg-gray-50 py-1.5 pr-2 pl-7 text-xs"
              />
            </div>
            <select name="sort" defaultValue={sort} className="rounded border border-gray-300 bg-gray-50 px-2 py-1.5 text-xs">
              {Object.entries(SORTS).map(([k, v]) => (
                <option key={k} value={k}>
                  Sort: {v}
                </option>
              ))}
            </select>
            <button type="submit" className="rounded bg-brand-green px-3 py-1.5 text-xs font-semibold text-white">
              Go
            </button>
          </form>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-gray-100 text-left text-xs text-gray-400">
                <th className="py-2 pr-3 font-normal">Product</th>
                <th className="py-2 pr-3 text-right font-normal">On hand</th>
                <th className="py-2 pr-3 text-right font-normal">Cost value</th>
                <th className="hidden py-2 pr-3 text-right font-normal lg:table-cell">Retail value</th>
                <th className="py-2 pr-3 text-right font-normal">Sold {VELOCITY_DAYS}d</th>
                <th className="py-2 pr-3 text-right font-normal">Days cover</th>
                <th className="py-2 pr-3 text-right font-normal">Reorder</th>
                <th className="py-2 font-normal">Status</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.id} className="border-b border-gray-50 last:border-0 hover:bg-gray-50">
                  <td className="py-2 pr-3">
                    <Link href={`/admin/products/${r.productId}`} className="text-gray-800 hover:text-brand-green">
                      {r.name}
                    </Link>
                    <p className="text-[11px] text-gray-400">
                      {r.sku} · {r.category}
                    </p>
                  </td>
                  <td className="py-2 pr-3 text-right whitespace-nowrap text-gray-800">
                    {r.qty.toLocaleString()}
                    {r.unitLabel && <span className="ml-1 text-[11px] text-gray-400">{r.unitLabel}</span>}
                    <p className="text-[10px] text-gray-400">min {r.threshold}</p>
                  </td>
                  <td className="py-2 pr-3 text-right whitespace-nowrap text-gray-700">
                    {r.costValue == null ? <span className="text-gray-300" title="No cost price set">—</span> : formatMVR(r.costValue)}
                  </td>
                  <td className="hidden py-2 pr-3 text-right whitespace-nowrap text-gray-700 lg:table-cell">
                    {r.retailValue == null ? "—" : formatMVR(r.retailValue)}
                  </td>
                  <td className="py-2 pr-3 text-right text-gray-700">{r.sold30.toLocaleString()}</td>
                  <td
                    className={`py-2 pr-3 text-right ${
                      r.daysOfCover != null && r.daysOfCover < 7 ? "font-semibold text-brand-red" : "text-gray-700"
                    }`}
                  >
                    {r.daysOfCover == null ? "—" : r.daysOfCover > 365 ? "365+" : Math.floor(r.daysOfCover)}
                  </td>
                  <td className="py-2 pr-3 text-right font-semibold text-gray-800">
                    {r.reorderQty > 0 ? r.reorderQty.toLocaleString() : <span className="font-normal text-gray-300">—</span>}
                  </td>
                  <td className="py-2">
                    <span className={`rounded px-2 py-0.5 text-[11px] font-semibold whitespace-nowrap ${HEALTH[r.health].className}`}>
                      {HEALTH[r.health].label}
                    </span>
                  </td>
                </tr>
              ))}
              {rows.length === 0 && (
                <tr>
                  <td colSpan={8} className="py-8 text-center text-xs text-gray-400">
                    No items match.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
        <p className="mt-3 text-[11px] text-gray-400">
          Days of cover = stock on hand ÷ average daily units sold over the last {VELOCITY_DAYS} days. Reorder suggests
          enough to cover {COVER_TARGET_DAYS} days of sales (and at least clear the low-stock threshold). Values use each
          product&apos;s default unit price and cost.
        </p>
      </Card>
    </div>
  );
}

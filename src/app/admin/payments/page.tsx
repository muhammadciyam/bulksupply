import Link from "next/link";
import { redirect } from "next/navigation";
import { Clock, Search, Wallet } from "lucide-react";
import { auth } from "@/auth";
import { canVerifyPayment } from "@/lib/roles";
import { formatDate, formatMVR } from "@/lib/format";
import { expireOverduePayments } from "@/lib/auto-cancel";
import { getAwaitingSlipOrders, getPaymentSlips, resolveRange } from "@/lib/reports";
import { Card, ExportButton, Kpi, RangeFilter } from "../reports/ReportUI";
import { SlipReview } from "./SlipReview";

type Params = { status?: string; source?: string; q?: string; range?: string; from?: string; to?: string };

const TABS = [
  { key: undefined, label: "To review", countKey: "PENDING" },
  { key: "VERIFIED", label: "Verified", countKey: "VERIFIED" },
  { key: "REJECTED", label: "Rejected", countKey: "REJECTED" },
  { key: "all", label: "All", countKey: "ALL" },
] as const;

const SOURCES = [
  { key: undefined, label: "All sources" },
  { key: "customer", label: "Customer uploads" },
  { key: "staff", label: "Staff uploads" },
] as const;

function waitingText(min: number) {
  if (min < 60) return `${min} min`;
  if (min < 48 * 60) return `${Math.floor(min / 60)} hours`;
  return `${Math.floor(min / 1440)} days`;
}

export default async function PaymentSlipsPage({ searchParams }: { searchParams: Promise<Params> }) {
  const session = await auth();
  if (!session?.user) redirect("/admin/login");
  if (!canVerifyPayment(session.user.role)) redirect("/admin");

  await expireOverduePayments();

  const params = await searchParams;
  const range = resolveRange(params, "all");
  const [data, awaiting] = await Promise.all([
    getPaymentSlips({ status: params.status, source: params.source, q: params.q, range }),
    getAwaitingSlipOrders(),
  ]);
  const { rows, counts } = data;
  const activeTab = params.status && params.status !== "PENDING" ? params.status : undefined;

  const href = (patch: Partial<Params>) => {
    const merged = { ...params, ...patch };
    const p = new URLSearchParams(Object.entries(merged).filter(([, v]) => v) as [string, string][]);
    const s = p.toString();
    return `/admin/payments${s ? `?${s}` : ""}`;
  };
  const exportQs = new URLSearchParams(
    Object.entries({ ...params, status: params.status ?? "PENDING" }).filter(([, v]) => v) as [string, string][],
  ).toString();

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-brand-navy">Payment Slips</h1>
          <p className="text-xs text-gray-500">
            Review slips customers upload against their order total · {range.label}
          </p>
        </div>
        <ExportButton href={`/api/admin/reports/payments?${exportQs}`} />
      </div>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Kpi
          label="Waiting for review"
          value={String(counts.PENDING)}
          sub={`MVR ${formatMVR(data.pendingValue)}`}
          tone={counts.PENDING > 0 ? "warn" : "default"}
        />
        <Kpi
          label="Oldest waiting"
          value={counts.PENDING > 0 ? waitingText(data.oldestPendingMinutes) : "—"}
          sub={counts.PENDING > 0 ? "aim to review within 4 hours" : "queue is clear"}
          tone={data.oldestPendingMinutes >= 24 * 60 ? "bad" : data.oldestPendingMinutes >= 4 * 60 ? "warn" : "default"}
        />
        <Kpi
          label="Verified, not invoiced"
          value={String(data.readyToInvoice)}
          sub="ready for invoice"
          tone={data.readyToInvoice > 0 ? "warn" : "default"}
        />
        <Kpi
          label="Uploads by source"
          value={`${counts.customer} / ${counts.staff}`}
          sub="customer / staff"
        />
      </div>

      <RangeFilter
        basePath="/admin/payments"
        range={range}
        extra={{ status: params.status, source: params.source, q: params.q }}
        showAllTime
      />

      <div className="grid grid-cols-1 gap-4 xl:grid-cols-4">
        <section className="overflow-hidden rounded-lg border border-gray-200 bg-white xl:col-span-3">
          <div className="space-y-3 border-b border-gray-100 px-4 py-3">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap gap-1">
                {TABS.map((t) => {
                  const active = activeTab === t.key;
                  return (
                    <Link
                      key={t.label}
                      href={href({ status: t.key })}
                      className={`rounded-md px-3 py-1.5 text-xs font-semibold ${
                        active ? "bg-brand-green text-white" : "text-gray-600 hover:bg-gray-100"
                      }`}
                    >
                      {t.label}
                      <span
                        className={`ml-1.5 ${
                          active ? "text-white/80" : t.countKey === "PENDING" && counts.PENDING > 0 ? "font-bold text-amber-600" : "text-gray-400"
                        }`}
                      >
                        {counts[t.countKey]}
                      </span>
                    </Link>
                  );
                })}
              </div>
              <form action="/admin/payments" className="flex items-center gap-2">
                {Object.entries({ status: params.status, source: params.source, range: params.range, from: params.from, to: params.to })
                  .filter(([, v]) => v)
                  .map(([k, v]) => (
                    <input key={k} type="hidden" name={k} value={v} />
                  ))}
                <div className="relative">
                  <Search size={14} className="absolute top-1/2 left-2 -translate-y-1/2 text-gray-400" />
                  <input
                    name="q"
                    defaultValue={params.q}
                    placeholder="Order #, customer, phone"
                    className="w-52 rounded border border-gray-300 bg-gray-50 py-1.5 pr-2 pl-7 text-xs"
                  />
                </div>
              </form>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {SOURCES.map((s) => (
                <Link
                  key={s.label}
                  href={href({ source: s.key })}
                  className={`rounded-full border px-2.5 py-0.5 text-[11px] font-medium ${
                    params.source === s.key || (!s.key && !params.source)
                      ? "border-brand-navy bg-brand-navy text-white"
                      : "border-gray-200 text-gray-600 hover:border-gray-400"
                  }`}
                >
                  {s.label}
                </Link>
              ))}
              {data.status === "PENDING" && rows.length > 1 && (
                <span className="ml-auto self-center text-[11px] text-gray-400">Oldest first</span>
              )}
            </div>
          </div>

          {rows.length === 0 ? (
            <div className="px-3 py-12 text-center text-sm text-gray-400">
              <Wallet className="mx-auto mb-2 text-gray-300" size={24} />
              {data.status === "PENDING" ? "All caught up — no slips waiting for review." : "No payment slips found."}
            </div>
          ) : (
            <SlipReview rows={rows} canAct />
          )}
        </section>

        <Card title={`Awaiting slip upload (${awaiting.length})`}>
          {awaiting.length === 0 ? (
            <p className="text-xs text-gray-400">No orders are waiting on a customer payment.</p>
          ) : (
            <ul className="space-y-2">
              {awaiting.map((o) => (
                <li key={o.id} className="border-b border-gray-50 pb-2 text-xs last:border-0">
                  <Link href={`/admin/orders/${o.id}`} className="flex justify-between gap-2 hover:text-brand-green">
                    <span className="font-medium text-gray-800">#{o.orderNumber}</span>
                    <span className="text-gray-700">MVR {formatMVR(o.amount)}</span>
                  </Link>
                  <p className="truncate text-gray-500">{o.customer}</p>
                  {o.deadline && (
                    <p className={`flex items-center gap-1 ${o.dueSoon ? "font-semibold text-brand-red" : "text-gray-400"}`}>
                      <Clock size={11} /> Due {formatDate(o.deadline)}
                      {o.dueSoon && " · auto-cancels soon"}
                    </p>
                  )}
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>
    </div>
  );
}

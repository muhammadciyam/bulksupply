import Link from "next/link";
import { redirect } from "next/navigation";
import { Clock, FileText, Search, Wallet } from "lucide-react";
import { auth } from "@/auth";
import { canVerifyPayment } from "@/lib/roles";
import { formatDate, formatMVR, ORDER_STATUS_LABEL } from "@/lib/format";
import { expireOverduePayments } from "@/lib/auto-cancel";
import { getAwaitingSlipOrders, getPaymentSlips, resolveRange } from "@/lib/reports";
import { Card, ExportButton, Kpi, RangeFilter } from "../reports/ReportUI";
import { SlipActions } from "./SlipActions";

const STATUS_BADGE: Record<string, string> = {
  PENDING: "bg-amber-100 text-amber-700",
  VERIFIED: "bg-emerald-100 text-emerald-700",
  REJECTED: "bg-red-100 text-red-700",
};

const TABS = [
  { key: "", label: "All", countKey: "ALL" },
  { key: "PENDING", label: "Pending", countKey: "PENDING" },
  { key: "VERIFIED", label: "Verified", countKey: "VERIFIED" },
  { key: "REJECTED", label: "Rejected", countKey: "REJECTED" },
] as const;

export default async function PaymentSlipsPage({
  searchParams,
}: {
  searchParams: Promise<{ status?: string; q?: string; range?: string; from?: string; to?: string }>;
}) {
  const session = await auth();
  if (!session?.user) redirect("/admin/login");
  if (!canVerifyPayment(session.user.role)) redirect("/admin");

  await expireOverduePayments();

  const params = await searchParams;
  const range = resolveRange(params, "all");
  const [{ status, rows, counts }, awaiting] = await Promise.all([
    getPaymentSlips({ status: params.status, q: params.q, range }),
    getAwaitingSlipOrders(),
  ]);

  const pendingValue = rows.filter((r) => r.status === "PENDING").reduce((s, r) => s + r.amount, 0);
  const verifiedValue = rows.filter((r) => r.status === "VERIFIED").reduce((s, r) => s + r.amount, 0);
  const notInvoiced = rows.filter((r) => r.status === "VERIFIED" && !r.invoiceRef).length;

  const keep = (patch: Record<string, string | undefined>) => {
    const merged = { status: params.status, q: params.q, range: params.range, from: params.from, to: params.to, ...patch };
    const p = new URLSearchParams(Object.entries(merged).filter(([, v]) => v) as [string, string][]);
    const s = p.toString();
    return `/admin/payments${s ? `?${s}` : ""}`;
  };
  const exportQs = new URLSearchParams(
    Object.entries(params).filter(([, v]) => typeof v === "string" && v) as [string, string][],
  ).toString();

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-brand-navy">Payment Slips</h1>
          <p className="text-xs text-gray-500">Every slip uploaded by customers or staff · {range.label}</p>
        </div>
        <ExportButton href={`/api/admin/reports/payments?${exportQs}`} />
      </div>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Kpi
          label="Pending review"
          value={String(counts.PENDING)}
          sub={status === null || status === "PENDING" ? `MVR ${formatMVR(pendingValue)}` : undefined}
          tone={counts.PENDING > 0 ? "warn" : "default"}
        />
        <Kpi
          label="Verified"
          value={String(counts.VERIFIED)}
          sub={status === null || status === "VERIFIED" ? `MVR ${formatMVR(verifiedValue)}` : undefined}
          tone="good"
        />
        <Kpi
          label="Verified, not invoiced"
          value={String(notInvoiced)}
          sub="ready for invoice"
          tone={notInvoiced > 0 ? "warn" : "default"}
        />
        <Kpi label="Rejected" value={String(counts.REJECTED)} tone={counts.REJECTED > 0 ? "bad" : "default"} />
      </div>

      <RangeFilter
        basePath="/admin/payments"
        range={range}
        extra={{ status: params.status, q: params.q }}
        showAllTime
      />

      <div className="grid grid-cols-1 gap-4 xl:grid-cols-4">
        <section className="rounded-lg border border-gray-200 bg-white xl:col-span-3">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-gray-100 px-4 py-3">
            <div className="flex flex-wrap gap-1">
              {TABS.map((t) => {
                const active = (status ?? "") === t.key;
                return (
                  <Link
                    key={t.key}
                    href={keep({ status: t.key || undefined })}
                    className={`rounded-md px-3 py-1.5 text-xs font-semibold ${
                      active ? "bg-brand-green text-white" : "text-gray-600 hover:bg-gray-100"
                    }`}
                  >
                    {t.label}
                    <span className={`ml-1.5 ${active ? "text-white/80" : "text-gray-400"}`}>{counts[t.countKey]}</span>
                  </Link>
                );
              })}
            </div>
            <form action="/admin/payments" className="flex items-center gap-2">
              {Object.entries({ status: params.status, range: params.range, from: params.from, to: params.to })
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

          {rows.length === 0 ? (
            <div className="px-3 py-12 text-center text-sm text-gray-400">
              <Wallet className="mx-auto mb-2 text-gray-300" size={24} />
              No payment slips found.
            </div>
          ) : (
            <ul className="divide-y divide-gray-100">
              {rows.map((r) => (
                <li key={r.id} className="flex flex-col gap-3 px-4 py-3 sm:flex-row sm:items-start">
                  <a
                    href={`/api/orders/${r.orderId}/payment-slip/file`}
                    target="_blank"
                    rel="noreferrer"
                    className="flex h-16 w-16 shrink-0 items-center justify-center overflow-hidden rounded-md border border-gray-200 bg-gray-50 hover:border-brand-green"
                    title={`Open ${r.fileName}`}
                  >
                    {r.isImage ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        src={`/api/orders/${r.orderId}/payment-slip/file`}
                        alt={r.fileName}
                        loading="lazy"
                        className="h-full w-full object-cover"
                      />
                    ) : (
                      <FileText size={22} className="text-gray-400" />
                    )}
                  </a>

                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <Link href={`/admin/orders/${r.orderId}`} className="font-semibold text-gray-800 hover:text-brand-green">
                        #{r.orderNumber}
                      </Link>
                      <span className={`rounded px-2 py-0.5 text-[10px] font-bold ${STATUS_BADGE[r.status]}`}>{r.status}</span>
                      <span className="text-[11px] text-gray-400">{ORDER_STATUS_LABEL[r.orderStatus]}</span>
                    </div>
                    <p className="truncate text-sm text-gray-700">
                      {r.account ? `${r.account} · ` : ""}
                      {r.customer} <span className="text-xs text-gray-400">{r.phone}</span>
                    </p>
                    <p className="text-[11px] text-gray-400">
                      Uploaded {formatDate(r.uploadedAt)}
                      {r.status === "VERIFIED" && r.verifiedBy && ` · verified by ${r.verifiedBy}`}
                      {r.invoiceRef && ` · Invoice ${r.invoiceRef}`}
                    </p>
                    {r.status === "REJECTED" && r.rejectionReason && (
                      <p className="mt-1 rounded bg-red-50 px-2 py-1 text-[11px] text-brand-red">
                        Rejected: {r.rejectionReason}
                      </p>
                    )}
                  </div>

                  <div className="flex shrink-0 flex-row items-center justify-between gap-3 sm:w-56 sm:flex-col sm:items-end">
                    <p className="font-semibold whitespace-nowrap text-gray-800">MVR {formatMVR(r.amount)}</p>
                    {r.status === "PENDING" ? (
                      <SlipActions orderId={r.orderId} />
                    ) : r.status === "VERIFIED" && !r.invoiceRef ? (
                      <Link
                        href={`/admin/orders/${r.orderId}`}
                        className="rounded-md border border-gray-200 px-3 py-1 text-[11px] font-medium text-brand-green hover:border-brand-green"
                      >
                        Generate invoice
                      </Link>
                    ) : null}
                  </div>
                </li>
              ))}
            </ul>
          )}
        </section>

        <Card title="Awaiting slip upload">
          {awaiting.length === 0 ? (
            <p className="text-xs text-gray-400">No quoted orders waiting on payment.</p>
          ) : (
            <ul className="space-y-2">
              {awaiting.map((o) => {
                const overdueSoon = o.dueSoon;
                return (
                  <li key={o.id} className="border-b border-gray-50 pb-2 text-xs last:border-0">
                    <Link href={`/admin/orders/${o.id}`} className="flex justify-between gap-2 hover:text-brand-green">
                      <span className="font-medium text-gray-800">#{o.orderNumber}</span>
                      <span className="text-gray-700">MVR {formatMVR(o.amount)}</span>
                    </Link>
                    <p className="truncate text-gray-500">{o.customer}</p>
                    {o.deadline && (
                      <p className={`flex items-center gap-1 ${overdueSoon ? "font-semibold text-brand-red" : "text-gray-400"}`}>
                        <Clock size={11} /> Due {formatDate(o.deadline)}
                      </p>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </Card>
      </div>
    </div>
  );
}

import Link from "next/link";
import { Download, TrendingDown, TrendingUp } from "lucide-react";
import { formatMVR } from "@/lib/format";
import { RANGE_PRESETS, toDateInput, type ReportRange } from "@/lib/reports";

/** Preset chips + custom date range, submitted as a plain GET form. */
export function RangeFilter({
  basePath,
  range,
  extra,
  showAllTime,
}: {
  basePath: string;
  range: ReportRange;
  extra?: Record<string, string | undefined>;
  showAllTime?: boolean;
}) {
  const keep = Object.entries(extra ?? {}).filter(([, v]) => v) as [string, string][];
  const href = (key: string) => {
    const p = new URLSearchParams(keep);
    p.set("range", key);
    return `${basePath}?${p.toString()}`;
  };
  const presets = showAllTime ? [...RANGE_PRESETS, { key: "all", label: "All time" } as const] : RANGE_PRESETS;
  const lastDay = new Date(range.end);
  lastDay.setDate(lastDay.getDate() - 1);
  const today = toDateInput(new Date());

  return (
    <div className="flex flex-wrap items-end gap-3">
      <div className="flex flex-wrap gap-1.5">
        {presets.map((p) => (
          <Link
            key={p.key}
            href={href(p.key)}
            className={`rounded-full border px-3 py-1 text-xs font-medium ${
              range.key === p.key
                ? "border-brand-green bg-brand-green text-white"
                : "border-gray-200 bg-white text-gray-600 hover:border-brand-green"
            }`}
          >
            {p.label}
          </Link>
        ))}
      </div>
      <form action={basePath} className="flex flex-wrap items-end gap-2">
        {keep.map(([k, v]) => (
          <input key={k} type="hidden" name={k} value={v} />
        ))}
        <label className="text-[11px] text-gray-500">
          From
          <input
            type="date"
            name="from"
            max={today}
            defaultValue={range.start ? toDateInput(range.start) : undefined}
            className="mt-1 block rounded border border-gray-300 bg-gray-50 px-2 py-1 text-xs"
          />
        </label>
        <label className="text-[11px] text-gray-500">
          To
          <input
            type="date"
            name="to"
            max={today}
            defaultValue={toDateInput(lastDay)}
            className="mt-1 block rounded border border-gray-300 bg-gray-50 px-2 py-1 text-xs"
          />
        </label>
        <button
          type="submit"
          className="rounded bg-brand-green px-3 py-1.5 text-xs font-semibold text-white hover:bg-brand-green-dark"
        >
          Apply
        </button>
      </form>
    </div>
  );
}

export function ExportButton({ href, label = "Export CSV" }: { href: string; label?: string }) {
  return (
    <a
      href={href}
      className="inline-flex items-center gap-1.5 rounded-md border border-gray-200 bg-white px-3 py-1.5 text-xs font-semibold text-gray-700 hover:border-brand-green hover:text-brand-green"
    >
      <Download size={14} /> {label}
    </a>
  );
}

export function Kpi({
  label,
  value,
  sub,
  trend,
  tone = "default",
}: {
  label: string;
  value: string;
  sub?: string;
  trend?: number | null;
  tone?: "default" | "good" | "warn" | "bad";
}) {
  const toneClass = {
    default: "text-brand-navy",
    good: "text-brand-green",
    warn: "text-amber-600",
    bad: "text-brand-red",
  }[tone];
  return (
    <div className="rounded-lg border border-gray-200 bg-white p-4">
      <p className="text-xs text-gray-500">{label}</p>
      <p className={`mt-1 text-xl font-bold ${toneClass}`}>{value}</p>
      <div className="mt-0.5 flex items-center gap-2 text-[11px] text-gray-400">
        {trend != null && Number.isFinite(trend) && (
          <span
            className={`inline-flex items-center gap-0.5 font-semibold ${trend >= 0 ? "text-green-700" : "text-brand-red"}`}
          >
            {trend >= 0 ? <TrendingUp size={12} /> : <TrendingDown size={12} />}
            {trend >= 0 ? "+" : ""}
            {trend.toFixed(1)}%
          </span>
        )}
        {sub && <span>{sub}</span>}
      </div>
    </div>
  );
}

export function Card({
  title,
  action,
  children,
  className = "",
}: {
  title: string;
  action?: React.ReactNode;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <section className={`rounded-lg border border-gray-200 bg-white p-5 ${className}`}>
      <div className="mb-4 flex items-center justify-between gap-3">
        <h2 className="text-sm font-semibold text-brand-navy">{title}</h2>
        {action}
      </div>
      {children}
    </section>
  );
}

/**
 * Single-series column chart. Pure CSS: bars grow from the baseline with 4px
 * rounded tops, 2px gaps, and a hover tooltip per bar (hit target = full column).
 */
export function ColumnChart({
  data,
  valueLabel,
}: {
  data: { key: string; label: string; value: number; detail?: string }[];
  valueLabel: string;
}) {
  const max = Math.max(...data.map((d) => d.value), 0);
  const niceMax = max > 0 ? niceCeil(max) : 1;
  const ticks = [niceMax, niceMax / 2, 0];
  const labelEvery = Math.max(1, Math.ceil(data.length / 10));

  if (data.length === 0) return <p className="text-xs text-gray-400">No data for this period.</p>;

  return (
    <div className="flex gap-2">
      <div className="flex h-48 flex-col justify-between pb-5 text-right text-[10px] text-gray-400">
        {ticks.map((t) => (
          <span key={t} className="-translate-y-1/2 leading-none first:translate-y-0 last:translate-y-0">
            {compact(t)}
          </span>
        ))}
      </div>
      <div className="relative min-w-0 flex-1">
        <div className="pointer-events-none absolute inset-x-0 top-0 bottom-5 flex flex-col justify-between">
          {ticks.map((t) => (
            <div key={t} className={`border-t ${t === 0 ? "border-gray-300" : "border-dashed border-gray-100"}`} />
          ))}
        </div>
        <div className="relative flex h-48 items-stretch gap-[2px]">
          {data.map((d, i) => (
            <div key={d.key} className="group relative flex min-w-0 flex-1 flex-col">
              <div className="flex flex-1 items-end">
                <div
                  className="w-full rounded-t bg-brand-green/80 transition-colors group-hover:bg-brand-green"
                  style={{ height: `${(d.value / niceMax) * 100}%`, minHeight: d.value > 0 ? 2 : 0 }}
                />
              </div>
              <div className="h-5 overflow-visible pt-1 text-center text-[10px] whitespace-nowrap text-gray-400">
                {i % labelEvery === 0 ? d.label : ""}
              </div>
              <div className="pointer-events-none absolute bottom-full left-1/2 z-10 mb-1 hidden -translate-x-1/2 rounded-md bg-gray-900 px-2.5 py-1.5 text-[11px] whitespace-nowrap text-white shadow-lg group-hover:block">
                <p className="font-semibold">{d.label}</p>
                <p>
                  {valueLabel}: {formatMVR(d.value)}
                </p>
                {d.detail && <p className="text-white/70">{d.detail}</p>}
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

/** Horizontal share bars — label, bar, value. Text stays in text colours. */
export function ShareBars({
  rows,
  format = (n) => `MVR ${formatMVR(n)}`,
}: {
  rows: { label: string; value: number; sub?: string }[];
  format?: (n: number) => string;
}) {
  const total = rows.reduce((s, r) => s + r.value, 0);
  const max = Math.max(...rows.map((r) => r.value), 0);
  if (rows.length === 0) return <p className="text-xs text-gray-400">No data for this period.</p>;
  return (
    <ul className="space-y-3">
      {rows.map((r) => (
        <li key={r.label} className="group" title={`${r.label}: ${format(r.value)}`}>
          <div className="mb-1 flex items-baseline justify-between gap-3 text-xs">
            <span className="truncate font-medium text-gray-700">{r.label}</span>
            <span className="shrink-0 text-gray-500">
              {format(r.value)}
              <span className="ml-1.5 text-gray-400">{total > 0 ? ((r.value / total) * 100).toFixed(0) : 0}%</span>
            </span>
          </div>
          <div className="h-2 rounded-full bg-gray-100">
            <div
              className="h-2 rounded-full bg-brand-green/80 group-hover:bg-brand-green"
              style={{ width: `${max > 0 ? (r.value / max) * 100 : 0}%` }}
            />
          </div>
          {r.sub && <p className="mt-0.5 text-[10px] text-gray-400">{r.sub}</p>}
        </li>
      ))}
    </ul>
  );
}

function niceCeil(n: number) {
  const exp = Math.pow(10, Math.floor(Math.log10(n)));
  const f = n / exp;
  const nice = f <= 1 ? 1 : f <= 2 ? 2 : f <= 2.5 ? 2.5 : f <= 5 ? 5 : 10;
  return nice * exp;
}

export function compact(n: number) {
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(n % 1_000_000 ? 1 : 0)}M`;
  if (n >= 1_000) return `${(n / 1_000).toFixed(n % 1_000 ? 1 : 0)}k`;
  return String(Math.round(n));
}

export function pctChange(current: number, previous: number | null) {
  if (previous == null || previous === 0) return null;
  return ((current - previous) / previous) * 100;
}

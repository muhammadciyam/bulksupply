"use client";

import { useActionState, useMemo, useState, useTransition } from "react";
import Image from "next/image";
import Link from "next/link";
import { Clock, ExternalLink, Package, Search, Trash2, Zap } from "lucide-react";
import { formatMVR } from "@/lib/format";
import { dealPrice, type DealKind } from "@/lib/deals";
import { useNow } from "@/lib/use-now";
import { createDeal, deleteDeal, endDealNow, type DealFormState } from "./actions";

export type DealProductOption = {
  id: string;
  name: string;
  sku: string;
  imageUrl: string | null;
  price: number | null;
  unitLabel: string | null;
};

export type AdminDeal = {
  id: string;
  kind: DealKind;
  percent: number;
  startsAt: string;
  endsAt: string;
  maxQty: number | null;
  soldQty: number;
  productName: string;
  productSku: string;
  productSlug: string;
  imageUrl: string | null;
  price: number | null;
};

const DURATIONS: Record<DealKind, { label: string; hours: number }[]> = {
  FLASH: [
    { label: "2 hours", hours: 2 },
    { label: "6 hours", hours: 6 },
    { label: "12 hours", hours: 12 },
    { label: "24 hours", hours: 24 },
    { label: "48 hours", hours: 48 },
  ],
  LIMITED: [
    { label: "3 days", hours: 72 },
    { label: "7 days", hours: 168 },
    { label: "14 days", hours: 336 },
    { label: "30 days", hours: 720 },
  ],
};

// Shown in shop time, so the server and the browser agree.
const timeFmt = new Intl.DateTimeFormat("en-GB", {
  timeZone: "Indian/Maldives",
  day: "numeric",
  month: "short",
  hour: "2-digit",
  minute: "2-digit",
});
const fmt = (iso: string) => timeFmt.format(new Date(iso));

export function DealManager({ products, deals }: { products: DealProductOption[]; deals: AdminDeal[] }) {
  const now = useNow();
  const live = deals.filter((d) => Date.parse(d.startsAt) <= now && Date.parse(d.endsAt) > now);
  const scheduled = deals.filter((d) => Date.parse(d.startsAt) > now).reverse();
  const ended = deals.filter((d) => Date.parse(d.endsAt) <= now).slice(0, 30);

  return (
    <div className="grid gap-4 lg:grid-cols-[minmax(0,26rem)_1fr]">
      <DealForm products={products} />
      <div className="space-y-4">
        <DealList title="Live now" empty="No deals are running." deals={live} state="live" now={now} />
        {scheduled.length > 0 && <DealList title="Scheduled" deals={scheduled} state="scheduled" now={now} />}
        {ended.length > 0 && <DealList title="Ended" deals={ended} state="ended" now={now} />}
      </div>
    </div>
  );
}

function DealForm({ products }: { products: DealProductOption[] }) {
  const [state, formAction, pending] = useActionState<DealFormState, FormData>(createDeal, null);
  const [query, setQuery] = useState("");
  const [productId, setProductId] = useState("");
  const [kind, setKind] = useState<DealKind>("FLASH");
  const [percent, setPercent] = useState(20);
  const [startMode, setStartMode] = useState<"now" | "later">("now");
  const [startLocal, setStartLocal] = useState("");
  const [hours, setHours] = useState(6);
  const [maxQty, setMaxQty] = useState("");

  const product = products.find((p) => p.id === productId) ?? null;
  const matches = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return products.slice(0, 8);
    return products.filter((p) => p.name.toLowerCase().includes(q) || p.sku.toLowerCase().includes(q)).slice(0, 8);
  }, [products, query]);

  // Exact instants, worked out in the browser's own time zone.
  function times(): { startsAt: string; endsAt: string } | null {
    const start = startMode === "now" ? new Date() : startLocal ? new Date(startLocal) : null;
    if (!start || isNaN(start.getTime())) return null;
    return { startsAt: start.toISOString(), endsAt: new Date(start.getTime() + hours * 3600 * 1000).toISOString() };
  }

  return (
    <form
      action={(fd) => {
        const t = times();
        if (t) {
          fd.set("startsAt", t.startsAt);
          fd.set("endsAt", t.endsAt);
        }
        formAction(fd);
      }}
      className="h-fit space-y-4 rounded-xl border border-gray-200 bg-white p-4"
    >
      <h2 className="font-semibold text-brand-navy">New deal</h2>

      {/* Product */}
      <div>
        <label className="mb-1 block text-xs font-semibold text-gray-600">Product</label>
        <input type="hidden" name="productId" value={productId} />
        {product ? (
          <div className="flex items-center gap-2 rounded-lg border border-brand-green/40 bg-brand-green/5 p-2">
            <Thumb url={product.imageUrl} />
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-medium">{product.name}</p>
              <p className="text-xs text-gray-500">{product.sku}</p>
            </div>
            <button type="button" onClick={() => setProductId("")} className="text-xs font-semibold text-brand-green hover:underline">
              Change
            </button>
          </div>
        ) : (
          <div className="rounded-lg border border-gray-200">
            <div className="flex items-center gap-2 border-b border-gray-100 px-2">
              <Search size={14} className="text-gray-400" />
              <input
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search by name or SKU"
                className="w-full py-2 text-sm outline-none"
              />
            </div>
            <ul className="max-h-60 overflow-y-auto">
              {matches.map((p) => (
                <li key={p.id}>
                  <button
                    type="button"
                    onClick={() => setProductId(p.id)}
                    className="flex w-full items-center gap-2 px-2 py-1.5 text-left hover:bg-gray-50"
                  >
                    <Thumb url={p.imageUrl} />
                    <span className="min-w-0 flex-1 truncate text-sm">{p.name}</span>
                    <span className="text-xs text-gray-400">{p.sku}</span>
                  </button>
                </li>
              ))}
              {matches.length === 0 && <li className="px-2 py-3 text-center text-xs text-gray-400">No products match.</li>}
            </ul>
          </div>
        )}
      </div>

      {/* Type */}
      <div>
        <label className="mb-1 block text-xs font-semibold text-gray-600">Deal type</label>
        <input type="hidden" name="kind" value={kind} />
        <div className="grid grid-cols-2 gap-2">
          {(["FLASH", "LIMITED"] as const).map((k) => (
            <button
              key={k}
              type="button"
              onClick={() => {
                setKind(k);
                setHours(DURATIONS[k][1].hours);
              }}
              aria-pressed={kind === k}
              className={`rounded-lg border p-2 text-left text-sm transition ${
                kind === k ? "border-orange-400 bg-orange-50 ring-1 ring-orange-300" : "border-gray-200 hover:border-gray-300"
              }`}
            >
              <span className="flex items-center gap-1 font-semibold">
                {k === "FLASH" ? <Zap size={14} className="text-red-500" fill="currentColor" /> : <Clock size={14} className="text-orange-500" />}
                {k === "FLASH" ? "Flash deal" : "Limited time"}
              </span>
              <span className="text-xs text-gray-500">{k === "FLASH" ? "Hours, big countdown on top" : "Runs for days"}</span>
            </button>
          ))}
        </div>
      </div>

      {/* Discount */}
      <div>
        <label htmlFor="deal-percent" className="mb-1 block text-xs font-semibold text-gray-600">
          Discount
        </label>
        <div className="flex items-center gap-2">
          <input
            id="deal-percent"
            name="percent"
            type="number"
            min={1}
            max={90}
            value={percent}
            onChange={(e) => setPercent(Number(e.target.value))}
            className="w-20 rounded-md border border-gray-300 px-2 py-1.5 text-sm"
          />
          <span className="text-sm text-gray-500">% off</span>
          <div className="ml-auto flex gap-1">
            {[10, 20, 30, 50].map((v) => (
              <button
                key={v}
                type="button"
                onClick={() => setPercent(v)}
                className={`rounded-full px-2 py-0.5 text-xs font-semibold ${
                  percent === v ? "bg-red-600 text-white" : "bg-gray-100 text-gray-600 hover:bg-gray-200"
                }`}
              >
                {v}%
              </button>
            ))}
          </div>
        </div>
        {product?.price != null && percent >= 1 && percent <= 90 && (
          <p className="mt-1.5 text-xs text-gray-600">
            {product.unitLabel}: <s className="text-gray-400">MVR {formatMVR(product.price)}</s>{" "}
            <span className="font-bold text-red-600">MVR {formatMVR(dealPrice(product.price, percent))}</span>
          </p>
        )}
      </div>

      {/* When */}
      <div>
        <label className="mb-1 block text-xs font-semibold text-gray-600">Starts</label>
        <div className="flex flex-wrap items-center gap-3 text-sm">
          <label className="flex items-center gap-1.5">
            <input type="radio" checked={startMode === "now"} onChange={() => setStartMode("now")} /> Now
          </label>
          <label className="flex items-center gap-1.5">
            <input type="radio" checked={startMode === "later"} onChange={() => setStartMode("later")} /> At
          </label>
          {startMode === "later" && (
            <input
              type="datetime-local"
              value={startLocal}
              onChange={(e) => setStartLocal(e.target.value)}
              className="rounded-md border border-gray-300 px-2 py-1 text-sm"
            />
          )}
        </div>
        <label className="mb-1 mt-3 block text-xs font-semibold text-gray-600">Runs for</label>
        <div className="flex flex-wrap gap-1.5">
          {DURATIONS[kind].map((d) => (
            <button
              key={d.hours}
              type="button"
              onClick={() => setHours(d.hours)}
              className={`rounded-full px-3 py-1 text-xs font-semibold ring-1 ${
                hours === d.hours ? "bg-gray-900 text-white ring-gray-900" : "bg-white text-gray-600 ring-gray-200 hover:ring-gray-300"
              }`}
            >
              {d.label}
            </button>
          ))}
        </div>
      </div>

      {/* Cap */}
      <div>
        <label htmlFor="deal-max" className="mb-1 block text-xs font-semibold text-gray-600">
          Quantity at the deal price <span className="font-normal text-gray-400">(optional)</span>
        </label>
        <input
          id="deal-max"
          name="maxQty"
          type="number"
          min={1}
          value={maxQty}
          onChange={(e) => setMaxQty(e.target.value)}
          placeholder="No limit"
          className="w-32 rounded-md border border-gray-300 px-2 py-1.5 text-sm"
        />
        <p className="mt-1 text-xs text-gray-400">Shows a &quot;claimed&quot; bar and &quot;Only N left&quot;. The deal closes when they&apos;re gone.</p>
      </div>

      {state?.error && <p className="rounded-md bg-red-50 px-3 py-2 text-sm text-red-700">{state.error}</p>}
      {state?.ok && <p className="rounded-md bg-green-50 px-3 py-2 text-sm text-green-700">{state.ok}</p>}

      <button
        type="submit"
        disabled={pending || !productId || (startMode === "later" && !startLocal)}
        className="w-full rounded-md bg-gradient-to-r from-red-600 to-orange-500 py-2 text-sm font-bold text-white shadow-sm hover:opacity-95 disabled:opacity-50"
      >
        {pending ? "Saving…" : `Start ${kind === "FLASH" ? "flash deal" : "limited-time deal"}`}
      </button>
    </form>
  );
}

function DealList({
  title,
  empty,
  deals,
  state,
  now,
}: {
  title: string;
  empty?: string;
  deals: AdminDeal[];
  state: "live" | "scheduled" | "ended";
  now: number;
}) {
  return (
    <section className="rounded-xl border border-gray-200 bg-white">
      <h2 className="flex items-center gap-2 border-b border-gray-100 px-4 py-2.5 font-semibold text-brand-navy">
        {state === "live" && <span className="h-2 w-2 animate-pulse rounded-full bg-red-500" />}
        {title}
        <span className="rounded-full bg-gray-100 px-2 text-xs font-medium text-gray-500">{deals.length}</span>
      </h2>
      {deals.length === 0 ? (
        <p className="px-4 py-6 text-center text-sm text-gray-400">{empty}</p>
      ) : (
        <ul className="divide-y divide-gray-100">
          {deals.map((d) => (
            <DealRow key={d.id} deal={d} state={state} now={now} />
          ))}
        </ul>
      )}
    </section>
  );
}

function DealRow({ deal, state, now }: { deal: AdminDeal; state: "live" | "scheduled" | "ended"; now: number }) {
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const run = (fn: () => Promise<DealFormState>) =>
    startTransition(async () => {
      const res = await fn();
      setError(res?.error ?? null);
    });
  const msLeft = Date.parse(state === "scheduled" ? deal.startsAt : deal.endsAt) - now;
  const hoursLeft = Math.max(0, msLeft / 3600000);

  return (
    <li className={`flex flex-wrap items-center gap-3 px-4 py-2.5 ${pending ? "opacity-50" : ""}`}>
      <Thumb url={deal.imageUrl} />
      <div className="min-w-0 flex-1">
        <p className="flex items-center gap-1.5 truncate text-sm font-medium">
          <span
            className={`inline-flex shrink-0 items-center gap-0.5 rounded-full px-1.5 py-px text-[10px] font-bold text-white ${
              deal.kind === "FLASH" ? "bg-red-600" : "bg-orange-500"
            }`}
          >
            {deal.kind === "FLASH" ? <Zap size={9} fill="currentColor" /> : <Clock size={9} />}-{deal.percent}%
          </span>
          <span className="truncate">{deal.productName}</span>
          <Link href={`/product/${deal.productSlug}`} target="_blank" className="shrink-0 text-gray-400 hover:text-brand-green" title="View on shop">
            <ExternalLink size={12} />
          </Link>
        </p>
        <p className="text-xs text-gray-500">
          {fmt(deal.startsAt)} → {fmt(deal.endsAt)}
          {state !== "ended" && (
            <span suppressHydrationWarning className="ml-1.5 font-medium text-gray-700">
              · {state === "scheduled" ? "starts" : "ends"} in{" "}
              {hoursLeft >= 48 ? `${Math.floor(hoursLeft / 24)} days` : hoursLeft >= 1 ? `${Math.floor(hoursLeft)} h` : `${Math.ceil(hoursLeft * 60)} min`}
            </span>
          )}
        </p>
        <p className="text-xs text-gray-500">
          {deal.soldQty} sold{deal.maxQty != null && ` of ${deal.maxQty}`}
          {deal.price != null && (
            <>
              {" "}
              · <s>MVR {formatMVR(deal.price)}</s> → <span className="font-semibold text-red-600">MVR {formatMVR(dealPrice(deal.price, deal.percent))}</span>
            </>
          )}
        </p>
        {error && <p className="text-xs text-red-600">{error}</p>}
      </div>
      <div className="flex items-center gap-1.5">
        {state !== "ended" && (
          <button
            type="button"
            disabled={pending}
            onClick={() => run(() => endDealNow(deal.id))}
            className="rounded-md border border-gray-300 px-2.5 py-1 text-xs font-semibold text-gray-700 hover:bg-gray-50"
          >
            {state === "scheduled" ? "Cancel" : "End now"}
          </button>
        )}
        <button
          type="button"
          disabled={pending}
          onClick={() => {
            if (confirm(`Delete this deal on ${deal.productName}?`)) run(() => deleteDeal(deal.id));
          }}
          aria-label="Delete deal"
          className="rounded-md p-1.5 text-gray-400 hover:bg-red-50 hover:text-red-600"
        >
          <Trash2 size={14} />
        </button>
      </div>
    </li>
  );
}

function Thumb({ url }: { url: string | null }) {
  return (
    <span className="relative flex h-9 w-9 shrink-0 items-center justify-center overflow-hidden rounded-md bg-gray-100">
      {url ? <Image src={url} alt="" fill sizes="36px" className="object-cover" /> : <Package size={16} className="text-gray-300" />}
    </span>
  );
}

"use client";

import { useEffect } from "react";
import { Zap } from "lucide-react";
import { cartLineKey, useCartStore, type CartLine, type LinePriceInfo } from "@/lib/cart-store";
import { formatMVR } from "@/lib/format";

// "⚡ Deal -20%" tag under a cart line bought at a deal price.
export function CartLineDeal({ line }: { line: CartLine }) {
  if (!line.wasPrice || line.wasPrice <= line.price) return null;
  const off = Math.round((1 - line.price / line.wasPrice) * 100);
  return (
    <span className="ml-1 inline-flex items-center gap-0.5 rounded bg-red-50 px-1.5 py-px text-[10px] font-bold text-red-600">
      <Zap size={9} fill="currentColor" /> Deal -{off}%
    </span>
  );
}

// Line total, with the pre-deal total struck through beside it.
export function CartLinePrice({ line }: { line: CartLine }) {
  const deal = !!line.wasPrice && line.wasPrice > line.price;
  return (
    <span className="flex items-baseline gap-1.5">
      {deal && <s className="text-[11px] text-gray-400">{formatMVR(line.wasPrice! * line.quantity)}</s>}
      <span className={`text-sm font-semibold ${deal ? "text-red-600" : "text-brand-green"}`}>
        MVR {formatMVR(line.price * line.quantity)}
      </span>
    </span>
  );
}

// Keeps cart prices current while the cart is on screen: on open, every minute,
// and right when a deal in the cart ends, so the cart shows what checkout charges.
export function useCartPriceSync(active: boolean) {
  const lines = useCartStore((s) => s.lines);
  const applyPrices = useCartStore((s) => s.applyPrices);
  const refs = JSON.stringify(
    lines.map((l) => ({ productId: l.productId, unitLabel: l.unitLabel, variantId: l.variantId })).sort((a, b) =>
      cartLineKey(a).localeCompare(cartLineKey(b))
    )
  );
  const nextDealEnd = lines.reduce<number | null>((min, l) => {
    if (!l.dealEndsAt) return min;
    const t = Date.parse(l.dealEndsAt);
    return min == null || t < min ? t : min;
  }, null);

  useEffect(() => {
    if (!active || refs === "[]") return;
    let cancelled = false;
    const sync = () =>
      fetch("/api/cart-prices", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ lines: JSON.parse(refs) }),
      })
        .then((r) => (r.ok ? r.json() : null))
        .then((data: { prices?: Record<string, LinePriceInfo> } | null) => {
          if (!cancelled && data?.prices) applyPrices(data.prices);
        })
        .catch(() => {});

    sync();
    const every = setInterval(sync, 60_000);
    // Re-price a moment after the next deal in the cart ends.
    const untilEnd = nextDealEnd != null ? nextDealEnd - Date.now() + 1500 : null;
    const atEnd = untilEnd != null && untilEnd > 0 && untilEnd < 2 ** 31 - 1 ? setTimeout(sync, untilEnd) : null;
    return () => {
      cancelled = true;
      clearInterval(every);
      if (atEnd) clearTimeout(atEnd);
    };
  }, [active, refs, nextDealEnd, applyPrices]);
}

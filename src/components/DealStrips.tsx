"use client";

import Image from "next/image";
import Link from "next/link";
import { ChevronRight, Clock, Package, Zap } from "lucide-react";
import { formatMVR } from "@/lib/format";
import { dealLeft, dealPrice, isDealLive, type DealKind, type StoreDeal } from "@/lib/deals";
import { useNow } from "@/lib/use-now";
import type { ProductCardData } from "./ProductCard";

type DealProduct = ProductCardData & { deal: StoreDeal };

// Home-page deal rows: a bold "Flash Deals" strip with one shared countdown, and
// a calmer "Limited-time deals" strip. Both scroll sideways on small screens.
export function DealStrips({ products }: { products: ProductCardData[] }) {
  const now = useNow();
  const live = products
    .filter((p): p is DealProduct => isDealLive(p.deal, now))
    .sort((a, b) => Date.parse(a.deal.endsAt) - Date.parse(b.deal.endsAt));
  const flash = live.filter((p) => p.deal.kind === "FLASH");
  const limited = live.filter((p) => p.deal.kind === "LIMITED");
  if (live.length === 0) return null;

  return (
    <div className="mb-6 space-y-4">
      {flash.length > 0 && <Strip kind="FLASH" products={flash} now={now} />}
      {limited.length > 0 && <Strip kind="LIMITED" products={limited} now={now} />}
    </div>
  );
}

function Strip({ kind, products, now }: { kind: DealKind; products: DealProduct[]; now: number }) {
  const flash = kind === "FLASH";
  const maxOff = Math.max(...products.map((p) => p.deal.percent));
  // The strip counts down to the first deal to end.
  const endsIn = Date.parse(products[0].deal.endsAt) - now;

  return (
    <section
      className={`overflow-hidden rounded-2xl ring-1 ${
        flash ? "bg-gradient-to-b from-orange-50 to-white ring-orange-200" : "bg-gradient-to-b from-amber-50/70 to-white ring-amber-200/70"
      }`}
    >
      <header
        className={`flex flex-wrap items-center gap-x-3 gap-y-1.5 px-3 py-2.5 sm:px-4 ${
          flash ? "bg-gradient-to-r from-red-600 via-orange-500 to-amber-400 text-white" : "text-gray-900"
        }`}
      >
        <h2 className="flex items-center gap-1.5 text-base font-extrabold italic tracking-tight sm:text-lg">
          {flash ? (
            <Zap size={20} className="fill-yellow-300 text-yellow-300 animate-pulse" />
          ) : (
            <Clock size={18} className="text-orange-500" />
          )}
          {flash ? "Flash Deals" : "Limited-time deals"}
        </h2>
        <span
          className={`rounded-full px-2 py-0.5 text-[11px] font-bold ${
            flash ? "bg-white/20 text-white" : "bg-orange-500 text-white"
          }`}
        >
          Up to {maxOff}% off
        </span>
        <div className={`flex items-center gap-1 text-xs font-medium ${flash ? "text-white/90" : "text-gray-500"}`}>
          {flash ? "Ends in" : "Next ends in"}
          <TimeBoxes ms={endsIn} dark={flash} />
        </div>
        <Link
          href={`/deals?tab=${flash ? "flash" : "limited"}`}
          className={`ml-auto flex items-center text-xs font-semibold hover:underline ${
            flash ? "text-white" : "text-orange-600"
          }`}
        >
          See all <ChevronRight size={14} />
        </Link>
      </header>

      <div className="flex gap-2.5 overflow-x-auto px-3 py-3 sm:gap-3 sm:px-4 [scrollbar-width:thin]">
        {products.map((p) => (
          <DealTile key={p.id} product={p} now={now} />
        ))}
      </div>
    </section>
  );
}

// HH : MM : SS in little boxes (days shown in front when more than a day is left).
function TimeBoxes({ ms, dark }: { ms: number; dark: boolean }) {
  const total = Math.max(0, Math.floor(ms / 1000));
  const d = Math.floor(total / 86400);
  const parts = [Math.floor((total % 86400) / 3600), Math.floor((total % 3600) / 60), total % 60].map((n) =>
    String(n).padStart(2, "0")
  );
  const box = "inline-block min-w-[1.6rem] rounded-md bg-gray-900 px-1 py-0.5 text-center text-xs font-bold tabular-nums text-white";
  return (
    <span suppressHydrationWarning className="flex items-center gap-0.5">
      {d > 0 && (
        <span suppressHydrationWarning className={box}>
          {d}d
        </span>
      )}
      {parts.map((v, i) => (
        <span key={i} className="flex items-center gap-0.5">
          {i > 0 && <span className={`font-bold ${dark ? "text-white" : "text-gray-900"}`}>:</span>}
          <span suppressHydrationWarning className={box}>
            {v}
          </span>
        </span>
      ))}
    </span>
  );
}

function DealTile({ product, now }: { product: DealProduct; now: number }) {
  const { deal } = product;
  const image = product.images.find((img) => !img.outOfStock) ?? product.images[0];
  const unit = product.units[0];
  if (!unit) return null;
  const listPrice = image?.price ?? unit.price;
  const price = dealPrice(listPrice, deal.percent);
  const left = dealLeft(deal);
  const claimed = deal.maxQty ? Math.min(100, Math.round((deal.soldQty / deal.maxQty) * 100)) : null;
  const endsMs = Date.parse(deal.endsAt) - now;
  const href = product.slug ? `/product/${product.slug}` : "/deals";

  return (
    <Link
      href={href}
      className="group flex w-[8.5rem] shrink-0 flex-col rounded-xl bg-white p-1.5 ring-1 ring-gray-100 shadow-sm transition hover:-translate-y-0.5 hover:shadow-md sm:w-40"
    >
      <div className="relative aspect-square overflow-hidden rounded-lg bg-gray-50">
        {image ? (
          <Image
            src={image.url}
            alt={product.name}
            fill
            sizes="160px"
            className="object-cover transition-transform duration-500 group-hover:scale-105"
          />
        ) : (
          <Package className="absolute inset-0 m-auto text-gray-300" size={36} strokeWidth={1.2} />
        )}
        <span
          className={`absolute top-1.5 left-1.5 flex items-center gap-0.5 rounded-full px-1.5 py-0.5 text-[11px] font-extrabold text-white shadow ${
            deal.kind === "FLASH" ? "bg-gradient-to-r from-red-600 to-orange-500" : "bg-orange-500"
          }`}
        >
          {deal.kind === "FLASH" && <Zap size={10} fill="currentColor" />}-{deal.percent}%
        </span>
        {deal.kind === "LIMITED" && (
          <span
            suppressHydrationWarning
            className="absolute bottom-1.5 left-1.5 rounded-full bg-gray-900/75 px-1.5 py-0.5 text-[10px] font-semibold text-white backdrop-blur"
          >
            {endsInShort(endsMs)}
          </span>
        )}
      </div>

      <div className="px-0.5 pt-1.5">
        <p className="flex flex-wrap items-baseline gap-x-1">
          <span className="text-[10px] font-semibold text-red-500">MVR</span>
          <span className="text-base font-extrabold leading-none text-red-600">{formatMVR(price)}</span>
          <s className="text-[10px] text-gray-400">{formatMVR(listPrice)}</s>
        </p>
        <p className="mt-0.5 truncate text-xs text-gray-700" title={product.name}>
          {product.name}
        </p>
        {claimed != null ? (
          <div className="mt-1.5">
            <div className="h-1.5 overflow-hidden rounded-full bg-orange-100">
              <div
                className="h-full rounded-full bg-gradient-to-r from-orange-500 to-red-600"
                style={{ width: `${Math.max(6, claimed)}%` }}
              />
            </div>
            <p className="mt-0.5 text-[10px] font-semibold text-red-600">
              {left != null && left <= 10 ? `Only ${left} left!` : `${claimed}% claimed`}
            </p>
          </div>
        ) : (
          deal.soldQty > 0 && <p className="mt-1 text-[10px] font-medium text-gray-500">{deal.soldQty} sold</p>
        )}
      </div>
    </Link>
  );
}

// "Ends in 3d 4h" / "Ends in 05:12:09".
function endsInShort(ms: number) {
  const total = Math.max(0, Math.floor(ms / 1000));
  const d = Math.floor(total / 86400);
  const h = Math.floor((total % 86400) / 3600);
  if (d > 0) return `Ends in ${d}d ${h}h`;
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  return `Ends in ${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
}

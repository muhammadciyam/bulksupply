"use client";

import { useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { Check, Package, Play, Plus, Star, X, Zap } from "lucide-react";
import { useCartStore } from "@/lib/cart-store";
import { DEAL_KIND_LABEL, dealLeft, dealPrice, formatCountdown, isDealLive, type StoreDeal } from "@/lib/deals";
import { useNow } from "@/lib/use-now";
import { formatMVR, STOCK_BADGE } from "@/lib/format";
import { ImageLightbox } from "./ImageLightbox";

export type ProductCardImage = {
  id: string;
  url: string;
  label: string | null;
  price: number | null; // overrides the unit price while this photo is selected
  outOfStock: boolean;
  stockQty: number | null; // units left for this photo when tracked, else null
};

export type ProductCardData = {
  id: string;
  name: string;
  slug?: string; // product page address: /product/<slug>
  rating?: { avg: number; count: number }; // only when the product has reviews
  deal?: StoreDeal; // current or next flash / limited-time deal; check isDealLive before using
  sku: string;
  stockStatus: string;
  images: ProductCardImage[];
  videoUrl: string | null;
  // gstRate: GST % included in the price (0 = none). Shown in the cart only.
  units: { label: string; packSize: string; price: number; gstRate?: number }[];
};

function VideoModal({ src, onClose }: { src: string; onClose: () => void }) {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4" onClick={onClose}>
      <button onClick={onClose} aria-label="Close video" className="absolute top-4 right-4 text-white/80 hover:text-white">
        <X size={28} />
      </button>
      <video
        src={src}
        autoPlay
        controls
        playsInline
        loop
        onClick={(e) => e.stopPropagation()}
        className="max-h-[80vh] max-w-full rounded-md bg-black"
      />
    </div>
  );
}

export function ProductCard({ product }: { product: ProductCardData }) {
  const [unitIndex, setUnitIndex] = useState(0);
  // Start on the first photo that's actually in stock.
  const [imageIndex, setImageIndex] = useState(() => Math.max(0, product.images.findIndex((img) => !img.outOfStock)));
  const addLine = useCartStore((s) => s.addLine);
  const lines = useCartStore((s) => s.lines);
  const [added, setAdded] = useState(false);
  const [lightboxOpen, setLightboxOpen] = useState(false);
  const [videoOpen, setVideoOpen] = useState(false);
  const now = useNow(!!product.deal);
  const deal = isDealLive(product.deal, now) ? product.deal : null;
  const unit = product.units[unitIndex] ?? product.units[0];
  const badge = STOCK_BADGE[product.stockStatus];
  const image = product.images[imageIndex] ?? product.images[0];

  if (!unit) return null;

  const listPrice = image?.price ?? unit.price;
  const price = deal ? dealPrice(listPrice, deal.percent) : listPrice;
  // Deal extras: how much the customer saves, and how much of a capped deal has sold.
  const saving = deal ? Math.round((listPrice - price) * 100) / 100 : 0;
  const left = deal ? dealLeft(deal) : null;
  const soldPct = deal?.maxQty ? Math.min(100, Math.round((deal.soldQty / deal.maxQty) * 100)) : null;
  const photoOutOfStock = image?.outOfStock ?? false;
  // A photo counts as a separate choice (its own cart line) once there's more
  // than one to choose from, or when it carries its own name or price.
  const isVariant = !!image && (product.images.length > 1 || !!image.label || image.price != null || image.stockQty != null);
  const stockLeft = isVariant ? image.stockQty : null;
  const inCart = isVariant
    ? lines.filter((l) => l.productId === product.id && l.variantId === image.id).reduce((s, l) => s + l.quantity, 0)
    : 0;
  const cartFull = stockLeft != null && inCart >= stockLeft;
  // How many of exactly this choice (unit + photo) are already in the cart, shown on the add button.
  const inCartThis = lines
    .filter((l) => l.productId === product.id && l.unitLabel === unit.label && (l.variantId ?? null) === (isVariant ? image.id : null))
    .reduce((s, l) => s + l.quantity, 0);
  const href = product.slug ? `/product/${product.slug}` : null;
  // A plain "Each" unit (typical for price-by-photo products) adds nothing, so it isn't shown.
  const unitText = unit.label === "Each" && !unit.packSize ? null : unit.packSize ? `${unit.label} · ${unit.packSize}` : unit.label;

  function handleAdd() {
    if (photoOutOfStock || cartFull) return;
    addLine({
      productId: product.id,
      name: product.name,
      sku: product.sku,
      unitLabel: unit.label,
      packSize: unit.packSize,
      price,
      ...(deal ? { wasPrice: listPrice, dealEndsAt: deal.endsAt } : {}),
      gstRate: unit.gstRate ?? 0,
      // The photo shown on the card, so the cart can show it too.
      imageUrl: image?.url,
      ...(isVariant ? { variantId: image.id, variantLabel: image.label, maxQty: image.stockQty } : {}),
    });
    setAdded(true);
    setTimeout(() => setAdded(false), 1200);
  }

  return (
    <div
      className={`group relative flex flex-col rounded-2xl bg-white p-1.5 transition-all duration-300 hover:-translate-y-1 ${
        deal
          ? "ring-2 ring-red-500/70 shadow-[0_4px_14px_-4px_rgba(224,48,58,0.35)] hover:shadow-[0_14px_30px_-8px_rgba(224,48,58,0.45)]"
          : "ring-1 ring-gray-100 shadow-[0_1px_3px_rgba(16,24,40,0.06)] hover:shadow-[0_12px_28px_-8px_rgba(16,24,40,0.18)] hover:ring-brand-green/25"
      }`}
    >
      {/* Photo, with everything that belongs to it layered on top */}
      <div className="relative aspect-[4/5] overflow-hidden rounded-xl bg-gray-50 flex items-center justify-center">
        {image && href ? (
          <Link
            href={href}
            aria-label={`See details of ${product.name}`}
            className="absolute inset-0 outline-none focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-brand-green"
          >
            <Image
              src={image.url}
              alt={image.label ? `${product.name} – ${image.label}` : product.name}
              fill
              className={`object-cover transition-transform duration-500 ease-out group-hover:scale-[1.06] ${
                photoOutOfStock ? "grayscale opacity-60" : ""
              }`}
              sizes="(max-width: 640px) 50vw, (max-width: 1280px) 25vw, 16vw"
            />
          </Link>
        ) : image ? (
          <button
            type="button"
            onClick={() => setLightboxOpen(true)}
            aria-label={`View photos of ${product.name}`}
            className="absolute inset-0 cursor-zoom-in outline-none focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-brand-green"
          >
            <Image
              src={image.url}
              alt={image.label ? `${product.name} – ${image.label}` : product.name}
              fill
              className={`object-cover transition-transform duration-500 ease-out group-hover:scale-[1.06] ${
                photoOutOfStock ? "grayscale opacity-60" : ""
              }`}
              sizes="(max-width: 640px) 50vw, (max-width: 1280px) 25vw, 16vw"
            />
          </button>
        ) : (
          <Package className="text-gray-300" size={48} strokeWidth={1.2} />
        )}

        <div className="absolute top-2 left-2 flex flex-col items-start gap-1 pointer-events-none">
          {deal && (
            <span
              className={`flex items-center gap-0.5 rounded-full px-2 py-0.5 text-[11px] font-extrabold text-white shadow-sm ${
                deal.kind === "FLASH" ? "bg-gradient-to-r from-red-600 to-orange-500" : "bg-orange-500"
              }`}
            >
              {deal.kind === "FLASH" && <Zap size={11} fill="currentColor" />}-{deal.percent}%
            </span>
          )}
          {badge?.label && (
            <span className={`rounded-full px-2 py-0.5 text-[10px] font-bold shadow-sm ${badge.className}`}>{badge.label}</span>
          )}
          {stockLeft != null && stockLeft > 0 && stockLeft <= 5 && (
            <span className="rounded-full bg-brand-red px-2 py-0.5 text-[10px] font-bold text-white shadow-sm">
              Only {stockLeft} left
            </span>
          )}
        </div>

        {product.videoUrl && (
          <button
            type="button"
            onClick={() => setVideoOpen(true)}
            aria-label={`Play video of ${product.name}`}
            className="absolute top-2 right-2 h-8 w-8 rounded-full bg-white/90 text-brand-navy shadow backdrop-blur flex items-center justify-center hover:bg-white"
          >
            <Play size={13} className="ml-0.5" fill="currentColor" />
          </button>
        )}

        {photoOutOfStock && (
          <span className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 rounded-full bg-gray-900/75 px-3 py-1 text-[11px] font-semibold text-white whitespace-nowrap pointer-events-none">
            Out of stock
          </span>
        )}

        {product.images.length > 1 && (
          <div className="absolute bottom-2 left-2 right-2 flex gap-1 overflow-x-auto">
            {product.images.map((img, i) => (
              <button
                key={img.id}
                type="button"
                onClick={() => setImageIndex(i)}
                title={[img.label, img.outOfStock ? "Out of stock" : null].filter(Boolean).join(" · ") || undefined}
                aria-label={`Select ${img.label ?? `photo ${i + 1}`}${img.outOfStock ? " (out of stock)" : ""}`}
                aria-pressed={i === imageIndex}
                className={`relative h-7 w-7 shrink-0 rounded-lg overflow-hidden border-2 shadow-sm transition ${
                  i === imageIndex ? "border-brand-green scale-105" : "border-white/90 hover:border-white"
                }`}
              >
                <Image
                  src={img.url}
                  alt=""
                  fill
                  sizes="28px"
                  className={`object-cover ${img.outOfStock ? "grayscale opacity-50" : ""}`}
                />
                {img.outOfStock && (
                  <span className="absolute inset-0 flex items-center justify-center">
                    <span className="block h-px w-[140%] bg-gray-700 rotate-45" />
                  </span>
                )}
              </button>
            ))}
          </div>
        )}

      </div>

      {lightboxOpen && (
        <ImageLightbox
          images={product.images.map((img) => img.url)}
          initialIndex={imageIndex}
          alt={product.name}
          onClose={() => setLightboxOpen(false)}
        />
      )}
      {videoOpen && product.videoUrl && <VideoModal src={product.videoUrl} onClose={() => setVideoOpen(false)} />}

      {/* Deal bar: what kind of deal, and how long it has left */}
      {deal && (
        <div
          className={`mt-1.5 flex items-center justify-between gap-1 rounded-lg px-2 py-1 text-[11px] font-bold text-white ${
            deal.kind === "FLASH" ? "bg-gradient-to-r from-red-600 to-orange-500" : "bg-orange-500"
          }`}
        >
          <span className="flex min-w-0 items-center gap-1 truncate">
            <Zap size={12} fill="currentColor" className={deal.kind === "FLASH" ? "animate-pulse" : ""} />
            {DEAL_KIND_LABEL[deal.kind]}
          </span>
          <span suppressHydrationWarning className="shrink-0 tabular-nums">
            {formatCountdown(Date.parse(deal.endsAt) - now)}
          </span>
        </div>
      )}

      {/* Details: price, name and pack info, with the cart button at the bottom right */}
      <div className="flex grow items-end gap-2 px-1.5 pt-2 pb-1">
        <div className="flex min-w-0 flex-1 flex-col gap-0.5 self-start">
          <p className="flex flex-wrap items-baseline gap-x-1">
            <span className={`text-[11px] font-semibold ${deal ? "text-red-500" : "text-gray-400"}`}>MVR</span>
            <span
              className={`text-lg font-extrabold leading-none tracking-tight ${
                photoOutOfStock ? "text-gray-400" : deal ? "text-red-600" : "text-brand-navy"
              }`}
            >
              {formatMVR(price)}
            </span>
            {deal && <s className="text-[11px] text-gray-400">{formatMVR(listPrice)}</s>}
          </p>
          {deal && saving > 0 && (
            <p className="w-fit rounded bg-red-50 px-1.5 py-0.5 text-[10px] font-bold text-red-600">
              Save MVR {formatMVR(saving)}
            </p>
          )}
          {soldPct != null && left != null && (
            <div className="mt-0.5">
              <div className="h-1.5 w-full overflow-hidden rounded-full bg-red-100">
                <div className="h-full rounded-full bg-gradient-to-r from-red-600 to-orange-500" style={{ width: `${Math.max(soldPct, 6)}%` }} />
              </div>
              <p className="mt-0.5 text-[10px] font-semibold text-red-600">
                {left <= 5 ? `Hurry! Only ${left} left at this price` : `${soldPct}% sold · ${left} left`}
              </p>
            </div>
          )}
          <p className="mt-1 text-[13px] font-medium leading-snug text-gray-800 line-clamp-2" title={product.name}>
            {href ? (
              <Link href={href} className="hover:text-brand-green hover:underline underline-offset-2">
                {product.name}
              </Link>
            ) : (
              product.name
            )}
          </p>
          {product.rating && (
            <p className="flex items-center gap-1 text-[11px] text-gray-500">
              <Star size={11} className="fill-amber-400 text-amber-400" />
              <span className="font-semibold text-gray-700">{product.rating.avg.toFixed(1)}</span>
              <span>({product.rating.count})</span>
            </p>
          )}
          {image?.label && <p className="truncate text-[11px] font-semibold text-brand-green">{image.label}</p>}

          {product.units.length > 1 ? (
            <select
              value={unitIndex}
              onChange={(e) => setUnitIndex(Number(e.target.value))}
              aria-label="Pack size"
              className="mt-1 w-full rounded-lg border border-gray-200 bg-gray-50 px-2 py-1 text-[11px] text-gray-700 focus:outline-none focus:ring-2 focus:ring-brand-green/30"
            >
              {product.units.map((u, i) => (
                <option key={u.label} value={i}>
                  {u.packSize ? `${u.label} · ${u.packSize}` : u.label}
                </option>
              ))}
            </select>
          ) : (
            <p className="truncate text-[11px] text-gray-400">
              {unitText && <span className="text-gray-500">{unitText}</span>}
              {unitText && " · "}
              <span className="uppercase tracking-wide">{product.sku}</span>
            </p>
          )}
        </div>
        <button
          onClick={handleAdd}
          disabled={photoOutOfStock || cartFull}
          title={
            photoOutOfStock
              ? "This option is out of stock"
              : cartFull
                ? `All ${stockLeft} available are already in your cart`
                : "Add to cart"
          }
          aria-label={photoOutOfStock ? "Out of stock" : added ? "Added to cart" : "Add to cart"}
          className={`relative flex h-10 w-10 shrink-0 items-center justify-center rounded-full shadow-md transition-all duration-200 outline-none active:scale-90 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-green disabled:bg-gray-200 disabled:text-gray-400 disabled:shadow-none disabled:cursor-not-allowed ${
            added
              ? "bg-brand-green/15 text-brand-green shadow-none"
              : deal
                ? "bg-red-600 text-white shadow-red-500/30 hover:scale-110 hover:bg-red-700"
                : "bg-brand-green text-white shadow-brand-green/30 hover:scale-110 hover:bg-brand-green-dark"
          }`}
        >
          {added ? <Check size={18} strokeWidth={3} /> : <Plus size={20} strokeWidth={2.5} />}
          {inCartThis > 0 && !added && (
            <span className="absolute -top-1.5 -right-1.5 flex h-5 min-w-5 items-center justify-center rounded-full bg-brand-navy px-1 text-[10px] font-bold text-white ring-2 ring-white">
              {inCartThis}
            </span>
          )}
        </button>
      </div>
    </div>
  );
}

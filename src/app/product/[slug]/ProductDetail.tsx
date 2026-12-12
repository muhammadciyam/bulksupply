"use client";

import { useState } from "react";
import Image from "next/image";
import { useRouter } from "next/navigation";
import {
  Check,
  ChevronLeft,
  Clock,
  ChevronRight,
  Landmark,
  Minus,
  Package,
  PackageSearch,
  Play,
  Plus,
  ShieldCheck,
  ShoppingCart,
  Star,
  Truck,
  Zap,
  ZoomIn,
} from "lucide-react";
import { ImageLightbox } from "@/components/ImageLightbox";
import { useCartStore } from "@/lib/cart-store";
import { formatMVR, STOCK_BADGE } from "@/lib/format";
import { DEAL_KIND_LABEL, dealLeft, dealPrice, formatCountdown, isDealLive } from "@/lib/deals";
import { useNow } from "@/lib/use-now";
import type { ProductCardData } from "@/components/ProductCard";

export function ProductDetail({
  product,
  description,
  categoryName,
  rating,
  sold,
}: {
  product: ProductCardData;
  description: string | null;
  categoryName: string | null;
  rating: { avg: number; count: number } | null;
  sold: number;
}) {
  const router = useRouter();
  const addLine = useCartStore((s) => s.addLine);
  const lines = useCartStore((s) => s.lines);
  const openCartDrawer = useCartStore((s) => s.openDrawer);

  const [imageIndex, setImageIndex] = useState(() => Math.max(0, product.images.findIndex((img) => !img.outOfStock)));
  const [unitIndex, setUnitIndex] = useState(0);
  const [qty, setQty] = useState(1);
  const [added, setAdded] = useState(false);
  const [lightboxOpen, setLightboxOpen] = useState(false);
  const [showVideo, setShowVideo] = useState(false);
  const now = useNow(!!product.deal);
  const deal = isDealLive(product.deal, now) ? product.deal : null;

  const unit = product.units[unitIndex] ?? product.units[0];
  const image = product.images[imageIndex] ?? product.images[0];
  if (!unit) return null;

  const listPrice = image?.price ?? unit.price;
  const price = deal ? dealPrice(listPrice, deal.percent) : listPrice;
  const photoOutOfStock = image?.outOfStock ?? false;
  const isVariant = !!image && (product.images.length > 1 || !!image.label || image.price != null || image.stockQty != null);
  const stockLeft = isVariant ? image.stockQty : null;
  const inCart = lines
    .filter((l) => l.productId === product.id && l.unitLabel === unit.label && (l.variantId ?? null) === (isVariant ? image.id : null))
    .reduce((s, l) => s + l.quantity, 0);
  const maxQty = stockLeft != null ? Math.max(0, stockLeft - inCart) : 999;
  const unavailable = photoOutOfStock || product.stockStatus === "OUT_OF_STOCK" || maxQty === 0;
  const badge = STOCK_BADGE[product.stockStatus];
  const showUnitChoice = !(product.units.length === 1 && unit.label === "Each" && !unit.packSize);

  function add(): boolean {
    if (unavailable) return false;
    addLine(
      {
        productId: product.id,
        name: product.name,
        sku: product.sku,
        unitLabel: unit.label,
        packSize: unit.packSize,
        price,
        ...(deal ? { wasPrice: listPrice, dealEndsAt: deal.endsAt } : {}),
        gstRate: unit.gstRate ?? 0,
        imageUrl: image?.url,
        ...(isVariant ? { variantId: image.id, variantLabel: image.label, maxQty: image.stockQty } : {}),
      },
      Math.min(qty, maxQty)
    );
    return true;
  }

  function handleAdd() {
    if (!add()) return;
    setAdded(true);
    setTimeout(() => setAdded(false), 1500);
    openCartDrawer();
  }

  function handleBuyNow() {
    if (add()) router.push("/cart");
  }

  function step(dir: -1 | 1) {
    setQty((q) => Math.min(Math.max(1, q + dir), Math.max(1, maxQty)));
  }

  const go = (dir: -1 | 1) => {
    if (product.images.length < 2) return;
    setShowVideo(false);
    setImageIndex((i) => (i + dir + product.images.length) % product.images.length);
  };

  return (
    <div className="grid gap-6 lg:grid-cols-[minmax(0,1.05fr)_minmax(0,1fr)] lg:gap-10">
      {/* Gallery */}
      <div className="lg:sticky lg:top-24 lg:self-start">
        <div className="flex flex-col-reverse gap-3 sm:flex-row">
          {(product.images.length > 1 || product.videoUrl) && (
            <div className="flex gap-2 overflow-x-auto sm:max-h-[520px] sm:flex-col sm:overflow-y-auto sm:overflow-x-visible [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
              {product.images.map((img, i) => (
                <button
                  key={img.id}
                  type="button"
                  onMouseEnter={() => {
                    setShowVideo(false);
                    setImageIndex(i);
                  }}
                  onClick={() => {
                    setShowVideo(false);
                    setImageIndex(i);
                  }}
                  aria-label={`Show ${img.label ?? `photo ${i + 1}`}`}
                  aria-pressed={!showVideo && i === imageIndex}
                  className={`relative h-16 w-16 shrink-0 overflow-hidden rounded-lg border-2 transition ${
                    !showVideo && i === imageIndex ? "border-brand-green" : "border-transparent opacity-80 hover:opacity-100"
                  }`}
                >
                  <Image src={img.url} alt="" fill sizes="64px" className={`object-cover ${img.outOfStock ? "grayscale" : ""}`} />
                </button>
              ))}
              {product.videoUrl && (
                <button
                  type="button"
                  onClick={() => setShowVideo(true)}
                  aria-label="Play product video"
                  className={`flex h-16 w-16 shrink-0 items-center justify-center rounded-lg border-2 bg-gray-900 text-white ${
                    showVideo ? "border-brand-green" : "border-transparent"
                  }`}
                >
                  <Play size={20} fill="currentColor" />
                </button>
              )}
            </div>
          )}

          <div className="group relative aspect-square flex-1 overflow-hidden rounded-2xl bg-gray-50 ring-1 ring-gray-100">
            {showVideo && product.videoUrl ? (
              <video src={product.videoUrl} autoPlay controls playsInline className="h-full w-full bg-black object-contain" />
            ) : image ? (
              <button
                type="button"
                onClick={() => setLightboxOpen(true)}
                aria-label="Zoom photo"
                className="absolute inset-0 cursor-zoom-in"
              >
                <Image
                  src={image.url}
                  alt={image.label ? `${product.name} – ${image.label}` : product.name}
                  fill
                  priority
                  sizes="(max-width: 1024px) 100vw, 50vw"
                  className={`object-cover ${photoOutOfStock ? "grayscale opacity-60" : ""}`}
                />
                <span className="absolute bottom-3 right-3 flex items-center gap-1 rounded-full bg-white/90 px-2.5 py-1 text-[11px] font-medium text-gray-700 opacity-0 shadow transition group-hover:opacity-100">
                  <ZoomIn size={12} /> Click to zoom
                </span>
              </button>
            ) : (
              <div className="flex h-full items-center justify-center">
                <Package size={64} strokeWidth={1.2} className="text-gray-300" />
              </div>
            )}
            {badge?.label && !showVideo && (
              <span className={`absolute top-3 left-3 rounded-full px-2.5 py-1 text-[11px] font-bold shadow ${badge.className}`}>
                {badge.label}
              </span>
            )}
            {product.images.length > 1 && !showVideo && (
              <>
                <button
                  type="button"
                  onClick={() => go(-1)}
                  aria-label="Previous photo"
                  className="absolute left-2 top-1/2 flex h-9 w-9 -translate-y-1/2 items-center justify-center rounded-full bg-white/90 text-gray-700 shadow opacity-0 transition group-hover:opacity-100 max-sm:opacity-100"
                >
                  <ChevronLeft size={18} />
                </button>
                <button
                  type="button"
                  onClick={() => go(1)}
                  aria-label="Next photo"
                  className="absolute right-2 top-1/2 flex h-9 w-9 -translate-y-1/2 items-center justify-center rounded-full bg-white/90 text-gray-700 shadow opacity-0 transition group-hover:opacity-100 max-sm:opacity-100"
                >
                  <ChevronRight size={18} />
                </button>
                <span className="absolute bottom-3 left-3 rounded-full bg-black/55 px-2 py-0.5 text-[11px] font-medium text-white">
                  {imageIndex + 1} / {product.images.length}
                </span>
              </>
            )}
          </div>
        </div>
      </div>

      {/* Details */}
      <div className="min-w-0">
        {categoryName && <p className="text-xs font-medium uppercase tracking-wider text-brand-green">{categoryName}</p>}
        <h1 className="mt-1 text-xl font-bold leading-snug text-gray-900 sm:text-2xl">{product.name}</h1>

        <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-gray-500">
          {rating ? (
            <a href="#reviews" className="flex items-center gap-1 hover:text-brand-green">
              <Stars value={rating.avg} size={15} />
              <span className="font-semibold text-gray-800">{rating.avg.toFixed(1)}</span>
              <span className="underline-offset-2 hover:underline">
                ({rating.count} review{rating.count === 1 ? "" : "s"})
              </span>
            </a>
          ) : (
            <a href="#reviews" className="hover:text-brand-green hover:underline">
              No reviews yet
            </a>
          )}
          {sold > 0 && (
            <>
              <span className="text-gray-300">|</span>
              <span>
                <span className="font-semibold text-gray-800">{sold.toLocaleString()}</span> sold
              </span>
            </>
          )}
          <span className="text-gray-300">|</span>
          <span className="text-xs uppercase tracking-wide">SKU {product.sku}</span>
        </div>

        {/* Deal banner */}
        {deal && <DealBanner deal={deal} now={now} />}

        {/* Price */}
        <div
          className={`rounded-2xl px-4 py-3 ${
            deal
              ? "rounded-t-none bg-gradient-to-r from-red-50 via-orange-50/60 to-transparent ring-1 ring-orange-100"
              : "mt-4 bg-gradient-to-r from-brand-green/10 via-brand-green/5 to-transparent"
          }`}
        >
          <p className="flex flex-wrap items-baseline gap-x-1.5">
            <span className={`text-sm font-semibold ${deal ? "text-red-500" : "text-brand-green"}`}>MVR</span>
            <span className={`text-3xl font-extrabold tracking-tight sm:text-4xl ${deal ? "text-red-600" : "text-brand-navy"}`}>
              {formatMVR(price)}
            </span>
            {showUnitChoice && <span className="text-sm text-gray-500">/ {unit.label}</span>}
            {deal && (
              <>
                <s className="ml-1 text-base text-gray-400">MVR {formatMVR(listPrice)}</s>
                <span className="rounded-md bg-red-600 px-1.5 py-0.5 text-xs font-bold text-white">-{deal.percent}%</span>
              </>
            )}
          </p>
          {deal && (
            <p className="mt-1 text-xs font-semibold text-green-700">You save MVR {formatMVR(listPrice - price)}</p>
          )}
          {stockLeft != null && stockLeft > 0 && stockLeft <= 10 && (
            <p className="mt-1 text-xs font-semibold text-brand-red">Hurry, only {stockLeft} left!</p>
          )}
        </div>

        {/* Photo options */}
        {product.images.length > 1 && (
          <div className="mt-5">
            <p className="mb-2 text-sm text-gray-600">
              Option: <span className="font-semibold text-gray-900">{image?.label ?? `Photo ${imageIndex + 1}`}</span>
            </p>
            <div className="flex flex-wrap gap-2">
              {product.images.map((img, i) => (
                <button
                  key={img.id}
                  type="button"
                  onClick={() => {
                    setShowVideo(false);
                    setImageIndex(i);
                    setQty(1);
                  }}
                  disabled={img.outOfStock}
                  title={img.outOfStock ? "Out of stock" : undefined}
                  className={`flex items-center gap-2 rounded-xl border-2 p-1 pr-3 text-sm transition disabled:cursor-not-allowed disabled:opacity-40 ${
                    i === imageIndex ? "border-brand-green bg-brand-green/5" : "border-gray-200 hover:border-gray-300"
                  }`}
                >
                  <span className="relative h-9 w-9 overflow-hidden rounded-lg">
                    <Image src={img.url} alt="" fill sizes="36px" className="object-cover" />
                  </span>
                  <span className="text-left leading-tight">
                    {img.label ?? `Photo ${i + 1}`}
                    {img.price != null && (
                      <span className="block text-[11px] text-gray-500">
                        MVR {formatMVR(deal ? dealPrice(img.price, deal.percent) : img.price)}
                      </span>
                    )}
                  </span>
                </button>
              ))}
            </div>
          </div>
        )}

        {/* Pack size */}
        {showUnitChoice && (
          <div className="mt-5">
            <p className="mb-2 text-sm text-gray-600">Pack size</p>
            <div className="flex flex-wrap gap-2">
              {product.units.map((u, i) => (
                <button
                  key={u.label}
                  type="button"
                  onClick={() => {
                    setUnitIndex(i);
                    setQty(1);
                  }}
                  className={`rounded-xl border-2 px-3 py-1.5 text-sm transition ${
                    i === unitIndex
                      ? "border-brand-green bg-brand-green/5 font-semibold text-brand-green"
                      : "border-gray-200 text-gray-700 hover:border-gray-300"
                  }`}
                >
                  {u.label}
                  {u.packSize && <span className="ml-1 text-xs font-normal text-gray-500">· {u.packSize}</span>}
                </button>
              ))}
            </div>
          </div>
        )}

        {/* Quantity + buttons */}
        <div className="mt-5 flex items-center gap-3">
          <p className="text-sm text-gray-600">Quantity</p>
          <div className="flex items-center rounded-full border border-gray-200">
            <button
              type="button"
              onClick={() => step(-1)}
              disabled={qty <= 1}
              aria-label="Decrease quantity"
              className="flex h-9 w-9 items-center justify-center rounded-full text-gray-600 hover:bg-gray-50 disabled:opacity-30"
            >
              <Minus size={15} />
            </button>
            <span className="w-10 text-center text-sm font-semibold">{qty}</span>
            <button
              type="button"
              onClick={() => step(1)}
              disabled={qty >= maxQty}
              aria-label="Increase quantity"
              className="flex h-9 w-9 items-center justify-center rounded-full text-gray-600 hover:bg-gray-50 disabled:opacity-30"
            >
              <Plus size={15} />
            </button>
          </div>
          {inCart > 0 && <span className="text-xs text-gray-500">{inCart} already in cart</span>}
        </div>

        <div className="mt-5 hidden gap-3 sm:flex">
          <BuyButtons unavailable={unavailable} added={added} onAdd={handleAdd} onBuy={handleBuyNow} />
        </div>

        {/* Promises */}
        <div className="mt-6 grid gap-2 sm:grid-cols-3">
          <PromiseItem icon={<Landmark size={16} />} title="Bank transfer" text="Pay safely and upload your slip" />
          <PromiseItem icon={<Truck size={16} />} title="Delivery or pick-up" text="Choose at checkout" />
          <PromiseItem icon={<PackageSearch size={16} />} title="Track online" text="Follow your order anytime" />
        </div>

        {/* Description */}
        <section className="mt-6 rounded-2xl border border-gray-100 bg-white p-4 sm:p-5">
          <h2 className="mb-2 flex items-center gap-2 text-sm font-semibold text-gray-900">
            <ShieldCheck size={16} className="text-brand-green" /> Product details
          </h2>
          <dl className="mb-3 grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-sm">
            <dt className="text-gray-500">SKU</dt>
            <dd className="text-gray-800">{product.sku}</dd>
            {categoryName && (
              <>
                <dt className="text-gray-500">Category</dt>
                <dd className="text-gray-800">{categoryName}</dd>
              </>
            )}
            {showUnitChoice && (
              <>
                <dt className="text-gray-500">Pack</dt>
                <dd className="text-gray-800">{product.units.map((u) => (u.packSize ? `${u.label} (${u.packSize})` : u.label)).join(", ")}</dd>
              </>
            )}
          </dl>
          {description ? (
            <p className="whitespace-pre-line text-sm leading-relaxed text-gray-700">{description}</p>
          ) : (
            <p className="text-sm text-gray-400">No description yet.</p>
          )}
        </section>
      </div>

      {/* Phones: buy bar above the bottom navigation */}
      <div className="fixed inset-x-0 bottom-16 z-30 border-t border-gray-200 bg-white/95 px-3 py-2 backdrop-blur sm:hidden">
        <div className="flex items-center gap-2">
          <div className="mr-1 min-w-0">
            <p className="text-[10px] leading-none text-gray-400">MVR</p>
            <p className="text-lg font-extrabold leading-tight text-brand-navy">{formatMVR(price * qty)}</p>
          </div>
          <BuyButtons unavailable={unavailable} added={added} onAdd={handleAdd} onBuy={handleBuyNow} compact />
        </div>
      </div>

      {lightboxOpen && product.images.length > 0 && (
        <ImageLightbox
          images={product.images.map((img) => img.url)}
          initialIndex={imageIndex}
          alt={product.name}
          onClose={() => setLightboxOpen(false)}
        />
      )}
    </div>
  );
}

function BuyButtons({
  unavailable,
  added,
  onAdd,
  onBuy,
  compact = false,
}: {
  unavailable: boolean;
  added: boolean;
  onAdd: () => void;
  onBuy: () => void;
  compact?: boolean;
}) {
  const size = compact ? "h-11 text-sm" : "h-12 text-base";
  if (unavailable) {
    return (
      <button disabled className={`${size} flex-1 rounded-full bg-gray-200 font-semibold text-gray-500`}>
        Out of stock
      </button>
    );
  }
  return (
    <>
      <button
        type="button"
        onClick={onAdd}
        className={`${size} flex flex-1 items-center justify-center gap-2 rounded-full border-2 border-brand-green font-semibold text-brand-green transition hover:bg-brand-green/5 active:scale-[0.98]`}
      >
        {added ? <Check size={18} /> : <ShoppingCart size={18} />} {added ? "Added" : "Add to cart"}
      </button>
      <button
        type="button"
        onClick={onBuy}
        className={`${size} flex-1 rounded-full bg-brand-green font-semibold text-white shadow-lg shadow-brand-green/30 transition hover:bg-brand-green-dark active:scale-[0.98]`}
      >
        Buy now
      </button>
    </>
  );
}

function PromiseItem({ icon, title, text }: { icon: React.ReactNode; title: string; text: string }) {
  return (
    <div className="flex items-start gap-2.5 rounded-xl bg-gray-50 px-3 py-2.5">
      <span className="mt-0.5 text-brand-green">{icon}</span>
      <span className="leading-tight">
        <span className="block text-xs font-semibold text-gray-800">{title}</span>
        <span className="text-[11px] text-gray-500">{text}</span>
      </span>
    </div>
  );
}

export function Stars({ value, size = 14 }: { value: number; size?: number }) {
  return (
    <span className="relative inline-flex" aria-label={`${value.toFixed(1)} out of 5 stars`}>
      <span className="flex text-gray-200">
        {[0, 1, 2, 3, 4].map((i) => (
          <Star key={i} size={size} className="fill-current" />
        ))}
      </span>
      <span className="absolute inset-0 flex overflow-hidden text-amber-400" style={{ width: `${(value / 5) * 100}%` }}>
        {[0, 1, 2, 3, 4].map((i) => (
          <Star key={i} size={size} className="shrink-0 fill-current" />
        ))}
      </span>
    </span>
  );
}

// Bold strip above the price while a deal is live: what kind, how long is left
// and, for capped deals, how much has been claimed.
function DealBanner({ deal, now }: { deal: NonNullable<ProductCardData["deal"]>; now: number }) {
  const flash = deal.kind === "FLASH";
  const left = dealLeft(deal);
  const claimed = deal.maxQty ? Math.min(100, Math.round((deal.soldQty / deal.maxQty) * 100)) : null;
  return (
    <div
      className={`mt-4 rounded-t-2xl px-4 py-2.5 text-white ${
        flash ? "bg-gradient-to-r from-red-600 via-orange-500 to-amber-400" : "bg-gradient-to-r from-orange-500 to-amber-500"
      }`}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="flex items-center gap-1.5 text-sm font-extrabold italic tracking-tight sm:text-base">
          {flash ? <Zap size={18} className="fill-yellow-300 text-yellow-300" /> : <Clock size={17} />}
          {DEAL_KIND_LABEL[deal.kind]}
        </p>
        <p className="flex items-center gap-1.5 text-xs font-medium">
          Ends in
          <span suppressHydrationWarning className="rounded-md bg-gray-900 px-1.5 py-0.5 font-bold tabular-nums">
            {formatCountdown(Date.parse(deal.endsAt) - now)}
          </span>
        </p>
      </div>
      {claimed != null && (
        <div className="mt-2 flex items-center gap-2">
          <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-white/30">
            <div className="h-full rounded-full bg-yellow-300" style={{ width: `${Math.max(4, claimed)}%` }} />
          </div>
          <span className="shrink-0 text-[11px] font-semibold">
            {left != null && left <= 10 ? `Only ${left} left at this price` : `${claimed}% claimed`}
          </span>
        </div>
      )}
    </div>
  );
}

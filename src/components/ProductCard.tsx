"use client";

import { useState } from "react";
import Image from "next/image";
import { ShoppingCart, Check, Package, Play, X } from "lucide-react";
import { useCartStore } from "@/lib/cart-store";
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
  const unit = product.units[unitIndex] ?? product.units[0];
  const badge = STOCK_BADGE[product.stockStatus];
  const image = product.images[imageIndex] ?? product.images[0];

  if (!unit) return null;

  const price = image?.price ?? unit.price;
  const photoOutOfStock = image?.outOfStock ?? false;
  // A photo counts as a separate choice (its own cart line) once there's more
  // than one to choose from, or when it carries its own name or price.
  const isVariant = !!image && (product.images.length > 1 || !!image.label || image.price != null || image.stockQty != null);
  const stockLeft = isVariant ? image.stockQty : null;
  const inCart = isVariant
    ? lines.filter((l) => l.productId === product.id && l.variantId === image.id).reduce((s, l) => s + l.quantity, 0)
    : 0;
  const cartFull = stockLeft != null && inCart >= stockLeft;

  function handleAdd() {
    if (photoOutOfStock || cartFull) return;
    addLine({
      productId: product.id,
      name: product.name,
      sku: product.sku,
      unitLabel: unit.label,
      packSize: unit.packSize,
      price,
      gstRate: unit.gstRate ?? 0,
      // The photo shown on the card, so the cart can show it too.
      imageUrl: image?.url,
      ...(isVariant ? { variantId: image.id, variantLabel: image.label, maxQty: image.stockQty } : {}),
    });
    setAdded(true);
    setTimeout(() => setAdded(false), 1200);
  }

  return (
    <div className="group bg-white border border-gray-100 rounded-xl flex flex-col overflow-hidden shadow-sm transition-all duration-200 hover:-translate-y-0.5 hover:shadow-lg hover:border-brand-green/30">
      <div className="relative aspect-square bg-gray-50 flex items-center justify-center overflow-hidden">
        {image ? (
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
              className={`object-cover scale-105 transition-transform duration-500 group-hover:scale-115 ${
                photoOutOfStock ? "grayscale opacity-60" : ""
              }`}
              sizes="(max-width: 640px) 50vw, (max-width: 1280px) 25vw, 16vw"
            />
          </button>
        ) : (
          <Package className="text-gray-300" size={48} strokeWidth={1.2} />
        )}
        <div className="absolute top-2 left-2 flex flex-col items-start gap-1 pointer-events-none">
          {badge?.label && (
            <span className={`rounded-full px-2 py-0.5 text-[10px] font-bold shadow-sm ${badge.className}`}>{badge.label}</span>
          )}
          {stockLeft != null && stockLeft > 0 && (
            <span
              className={`rounded-full px-2 py-0.5 text-[10px] font-bold shadow-sm ${
                stockLeft <= 5 ? "bg-brand-red text-white" : "bg-white/95 text-green-700"
              }`}
            >
              {stockLeft <= 5 ? `Only ${stockLeft} left` : `${stockLeft} in stock`}
            </span>
          )}
        </div>
        {photoOutOfStock && (
          <span className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 rounded-full bg-gray-900/75 px-3 py-1 text-[11px] font-semibold text-white whitespace-nowrap pointer-events-none">
            Out of stock
          </span>
        )}
        {/* Photo choices sit on the photo, so cards with options stay as short as the rest. */}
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
                className={`relative h-7 w-7 shrink-0 rounded-md overflow-hidden border-2 shadow transition ${
                  i === imageIndex ? "border-brand-green" : "border-white/90 hover:border-white"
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
        {product.videoUrl && (
          <button
            type="button"
            onClick={() => setVideoOpen(true)}
            aria-label={`Play video of ${product.name}`}
            className="absolute top-2 right-2 h-8 w-8 rounded-full bg-white/90 text-brand-navy shadow flex items-center justify-center hover:bg-white"
          >
            <Play size={13} className="ml-0.5" fill="currentColor" />
          </button>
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
      <div className="p-2.5 sm:p-3 flex flex-col grow gap-1.5">
        <div className="min-w-0">
          <p className="truncate text-[10px] font-medium text-gray-400">
            <span className="uppercase tracking-wider">{product.sku}</span>
            {image?.label && <span className="text-brand-green"> · {image.label}</span>}
          </p>
          <p className="text-[13px] font-semibold text-gray-800 leading-snug line-clamp-2 min-h-[2.5em]" title={product.name}>
            {product.name}
          </p>
        </div>

        {product.units.length > 1 ? (
          <select
            value={unitIndex}
            onChange={(e) => setUnitIndex(Number(e.target.value))}
            aria-label="Pack size"
            className="text-[11px] border border-gray-200 rounded-md px-2 py-1 text-gray-700 bg-gray-50 w-full focus:outline-none focus:ring-2 focus:ring-brand-green/30"
          >
            {product.units.map((u, i) => (
              <option key={u.label} value={i}>
                {u.packSize ? `${u.label} · ${u.packSize}` : u.label}
              </option>
            ))}
          </select>
        ) : unit.label === "Each" && !unit.packSize ? null : (
          // A plain "Each" unit (typical for price-by-photo products) adds nothing, so it's hidden.
          <span className="text-[11px] text-gray-600 bg-gray-50 border border-gray-100 rounded-md px-2 py-0.5 w-fit max-w-full truncate">
            {unit.packSize ? `${unit.label} · ${unit.packSize}` : unit.label}
          </span>
        )}

        <div className="mt-auto pt-1.5 flex items-center justify-between gap-2 border-t border-gray-100">
          <div className="min-w-0">
            <span className="block text-[10px] leading-none text-gray-400">MVR</span>
            <span
              className={`block text-lg font-extrabold leading-tight tracking-tight ${
                photoOutOfStock ? "text-gray-400" : "text-brand-navy"
              }`}
            >
              {formatMVR(price)}
            </span>
          </div>
          <button
            onClick={handleAdd}
            disabled={photoOutOfStock || cartFull}
            title={
              photoOutOfStock
                ? "This option is out of stock"
                : cartFull
                  ? `All ${stockLeft} available are already in your cart`
                  : undefined
            }
            aria-label={photoOutOfStock ? "Out of stock" : added ? "Added to cart" : "Add to cart"}
            className={`flex items-center justify-center gap-1 h-9 min-w-9 px-2.5 sm:px-3 rounded-full text-xs font-semibold transition-all shrink-0 outline-none active:scale-95 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-green disabled:bg-gray-100 disabled:text-gray-400 disabled:cursor-not-allowed ${
              added
                ? "bg-brand-green/15 text-brand-green"
                : "bg-brand-green text-white shadow-sm shadow-brand-green/30 hover:bg-brand-green-dark"
            }`}
          >
            {added ? <Check size={15} /> : <ShoppingCart size={14} />}
            <span className="hidden sm:inline">{added ? "Added" : "Add"}</span>
          </button>
        </div>
      </div>
    </div>
  );
}

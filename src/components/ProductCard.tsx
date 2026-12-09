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
  // gst: the price includes GST.
  units: { label: string; packSize: string; price: number; gst?: boolean }[];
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
      // The photo shown on the card, so the cart can show it too.
      imageUrl: image?.url,
      ...(isVariant ? { variantId: image.id, variantLabel: image.label, maxQty: image.stockQty } : {}),
    });
    setAdded(true);
    setTimeout(() => setAdded(false), 1200);
  }

  return (
    <div className="bg-white border border-gray-200 rounded-md flex flex-col overflow-hidden hover:shadow-md transition-shadow">
      <div className="relative aspect-[4/5] bg-gray-50 flex items-center justify-center overflow-hidden">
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
              className={`object-cover scale-110 transition-transform duration-300 hover:scale-125 ${
                photoOutOfStock ? "grayscale opacity-60" : ""
              }`}
              sizes="(max-width: 640px) 50vw, 20vw"
            />
          </button>
        ) : (
          <Package className="text-gray-300" size={48} strokeWidth={1.2} />
        )}
        {badge?.label && (
          <span className={`absolute top-0 left-0 text-[10px] font-bold px-2 py-1 ${badge.className}`}>
            {badge.label}
          </span>
        )}
        {photoOutOfStock && (
          <span className="absolute bottom-1.5 left-1/2 -translate-x-1/2 text-[10px] font-bold px-2 py-0.5 rounded bg-gray-700 text-white whitespace-nowrap pointer-events-none">
            Out of Stock
          </span>
        )}
        {product.videoUrl && (
          <button
            type="button"
            onClick={() => setVideoOpen(true)}
            aria-label={`Play video of ${product.name}`}
            className="absolute top-1.5 right-1.5 h-7 w-7 rounded-full bg-black/60 text-white flex items-center justify-center hover:bg-black/80"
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
      <div className="p-2 flex flex-col grow gap-1">
        {product.images.length > 1 && (
          <div className="flex gap-1 overflow-x-auto pb-0.5">
            {product.images.map((img, i) => (
              <button
                key={img.id}
                type="button"
                onClick={() => setImageIndex(i)}
                title={[img.label, img.outOfStock ? "Out of stock" : null].filter(Boolean).join(" · ") || undefined}
                aria-label={`Select ${img.label ?? `photo ${i + 1}`}${img.outOfStock ? " (out of stock)" : ""}`}
                aria-pressed={i === imageIndex}
                className={`relative h-7 w-7 shrink-0 rounded overflow-hidden border-2 ${
                  i === imageIndex ? "border-brand-green" : "border-transparent"
                }`}
              >
                <Image
                  src={img.url}
                  alt=""
                  fill
                  sizes="28px"
                  className={`object-cover ${img.outOfStock ? "grayscale opacity-40" : ""}`}
                />
                {img.outOfStock && (
                  <span className="absolute inset-0 flex items-center justify-center">
                    <span className="block h-px w-[140%] bg-gray-600 rotate-45" />
                  </span>
                )}
              </button>
            ))}
          </div>
        )}
        <div>
          <p className="text-[11px] font-semibold text-gray-800 leading-snug line-clamp-2 uppercase tracking-tight">
            {product.name}
          </p>
          {image?.label && <p className="text-[10px] text-gray-600 font-medium">{image.label}</p>}
          <p className="text-[10px] text-gray-400">{product.sku}</p>
          {stockLeft != null && stockLeft > 0 && (
            <p className={`text-[10px] font-semibold ${stockLeft <= 5 ? "text-brand-red" : "text-green-700"}`}>
              {stockLeft <= 5 ? `Only ${stockLeft} left` : `${stockLeft} in stock`}
            </p>
          )}
        </div>

        {product.units.length > 1 ? (
          <select
            value={unitIndex}
            onChange={(e) => setUnitIndex(Number(e.target.value))}
            className="text-[11px] border border-gray-200 rounded-full px-2 py-0.5 text-gray-600 bg-gray-50 w-fit max-w-full"
          >
            {product.units.map((u, i) => (
              <option key={u.label} value={i}>
                {u.label} · {u.packSize}
              </option>
            ))}
          </select>
        ) : (
          <span className="text-[10px] text-gray-500 bg-gray-100 rounded-full px-2 py-0.5 w-fit">
            {unit.label} · {unit.packSize}
          </span>
        )}

        <div className="mt-auto flex items-end justify-between gap-2">
          <div>
            <div className="flex items-baseline gap-1">
              <span className="text-[10px] text-gray-400">MVR</span>
              <span className={`text-base font-bold ${photoOutOfStock ? "text-gray-400" : "text-brand-green"}`}>
                {formatMVR(price)}
              </span>
            </div>
            {unit.gst && <span className="block text-[9px] leading-none text-gray-400">incl. GST</span>}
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
            className={`flex items-center justify-center h-8 w-8 rounded-full transition-colors shrink-0 outline-none focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-green disabled:bg-gray-200 disabled:text-gray-400 disabled:cursor-not-allowed ${
              added ? "bg-brand-green/15 text-brand-green" : "bg-brand-green text-white hover:bg-brand-green-dark"
            }`}
          >
            {added ? <Check size={15} /> : <ShoppingCart size={14} />}
          </button>
        </div>
      </div>
    </div>
  );
}

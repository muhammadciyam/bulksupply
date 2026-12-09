"use client";

import { useEffect, useState } from "react";
import Image from "next/image";
import { Package } from "lucide-react";
import { ImageLightbox } from "./ImageLightbox";
import { useCartStore } from "@/lib/cart-store";

// A cart line's photo: tap it to see it full size.
export function CartThumb({ src, alt, size }: { src?: string; alt: string; size: number }) {
  const [open, setOpen] = useState(false);
  const box = { width: size, height: size };

  if (!src) {
    return (
      <div style={box} className="rounded bg-gray-50 border border-gray-100 flex items-center justify-center shrink-0">
        <Package size={Math.round(size * 0.4)} className="text-gray-300" />
      </div>
    );
  }
  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        style={box}
        aria-label={`View photo of ${alt}`}
        className="relative rounded bg-gray-50 border border-gray-100 overflow-hidden shrink-0 cursor-zoom-in hover:ring-2 hover:ring-brand-green/40"
      >
        <Image src={src} alt={alt} fill sizes={`${size * 2}px`} className="object-cover" />
      </button>
      {open && <ImageLightbox images={[src]} alt={alt} onClose={() => setOpen(false)} />}
    </>
  );
}

// Fills in photos and GST rates for cart lines added before the cart kept them.
export function useCartImageBackfill() {
  const lines = useCartStore((s) => s.lines);
  const fillLineInfo = useCartStore((s) => s.fillLineInfo);
  const missing = [...new Set(lines.filter((l) => !l.imageUrl || l.gstRate === undefined).map((l) => l.productId))]
    .sort()
    .join(",");

  useEffect(() => {
    if (!missing) return;
    let cancelled = false;
    fetch(`/api/cart-images?ids=${encodeURIComponent(missing)}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((info) => {
        if (!cancelled && info?.images && info?.gst) fillLineInfo(info);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [missing, fillLineInfo]);
}

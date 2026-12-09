"use client";

import { useEffect, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { ArrowRight, ChevronLeft, ChevronRight } from "lucide-react";
import { BANNER_SLIDES } from "@/lib/banners";

// Each tile plays its own distinct animation while it's the active slide.
const ANIMATIONS = ["banner-anim-fade", "banner-anim-slide-up", "banner-anim-zoom", "banner-anim-slide-side"];

function BannerTile({
  slide,
  images,
  active,
  animation,
}: {
  slide: (typeof BANNER_SLIDES)[number];
  images: string[];
  active: boolean;
  animation: string;
}) {
  // Only the active slide shows on mobile (single-slide-at-a-time), while
  // desktop keeps all four tiles visible side by side.
  const mobileVisibility = active ? "" : "hidden md:block";
  const [imgIndex, setImgIndex] = useState(0);

  // If this banner has multiple images, cycle through them on its own timer,
  // independent of which tile is currently "active" in the outer rotation.
  useEffect(() => {
    if (images.length < 2) return;
    const id = setInterval(() => {
      setImgIndex((i) => (i + 1) % images.length);
    }, 3000);
    return () => clearInterval(id);
  }, [images.length]);

  // Admin-uploaded photos take priority; otherwise fall back to the built-in
  // illustration for this banner's theme.
  const image = images.length ? images[imgIndex % images.length] : slide.defaultImage;

  return (
    <Link
      href={`/?category=${slide.categorySlug}`}
      aria-label={`Shop ${slide.title}`}
      className={`group relative h-48 md:h-44 rounded-lg overflow-hidden text-white p-4 flex flex-col justify-end transition-transform hover:-translate-y-0.5 ${mobileVisibility} ${
        image ? "bg-gray-800" : `bg-gradient-to-br ${slide.from} ${slide.to}`
      } ${active ? `ring-2 ring-brand-green ${animation}` : ""}`}
    >
      {image && (
        <>
          <Image
            key={image}
            src={image}
            alt=""
            fill
            className="object-cover banner-anim-fade transition-transform duration-500 group-hover:scale-105"
            sizes="(max-width: 768px) 100vw, 25vw"
            unoptimized={image.endsWith(".svg")}
            // Banners sit at the top of the home page, so load them straight away.
            loading="eager"
          />
          <div className="absolute inset-0 bg-gradient-to-t from-black/70 via-black/10 to-transparent" />
        </>
      )}
      <p className="relative text-sm md:text-base font-bold leading-tight">{slide.title}</p>
      <p className="relative text-xs md:text-sm opacity-90 leading-tight">{slide.subtitle}</p>
      <span className="relative mt-2 inline-flex w-fit items-center gap-1 rounded-full bg-white/20 px-2.5 py-0.5 text-[11px] font-semibold backdrop-blur-sm transition-colors group-hover:bg-white group-hover:text-gray-900">
        Shop now <ArrowRight size={12} />
      </span>
    </Link>
  );
}

export function BannerCarousel({ imagesBySlot = [] }: { imagesBySlot?: string[][] }) {
  const [index, setIndex] = useState(0);

  useEffect(() => {
    const id = setInterval(() => {
      setIndex((i) => (i + 1) % BANNER_SLIDES.length);
    }, 5000);
    return () => clearInterval(id);
  }, []);

  function prev() {
    setIndex((i) => (i - 1 + BANNER_SLIDES.length) % BANNER_SLIDES.length);
  }
  function next() {
    setIndex((i) => (i + 1) % BANNER_SLIDES.length);
  }

  return (
    <div className="relative">
      <div className="grid grid-cols-1 md:grid-cols-4 gap-3">
        {BANNER_SLIDES.map((s, i) => (
          <BannerTile
            key={s.slot}
            slide={s}
            images={imagesBySlot[i] ?? []}
            active={i === index}
            animation={ANIMATIONS[i]}
          />
        ))}
      </div>

      {/* Mobile: arrows overlaid directly on the single visible slide */}
      <button
        aria-label="Previous"
        onClick={prev}
        className="md:hidden absolute left-2 top-1/2 -translate-y-1/2 h-8 w-8 rounded-full bg-white/90 text-gray-700 flex items-center justify-center shadow"
      >
        <ChevronLeft size={18} />
      </button>
      <button
        aria-label="Next"
        onClick={next}
        className="md:hidden absolute right-2 top-1/2 -translate-y-1/2 h-8 w-8 rounded-full bg-white/90 text-gray-700 flex items-center justify-center shadow"
      >
        <ChevronRight size={18} />
      </button>

      {/* Desktop: arrows + dots below the grid */}
      <div className="hidden md:flex justify-center gap-1 mt-2">
        <button aria-label="Previous" onClick={prev} className="p-1 text-gray-400 hover:text-brand-green">
          <ChevronLeft size={16} />
        </button>
        {BANNER_SLIDES.map((s, i) => (
          <span
            key={s.slot}
            className={`h-1.5 w-1.5 rounded-full ${i === index ? "bg-brand-green" : "bg-gray-300"}`}
          />
        ))}
        <button aria-label="Next" onClick={next} className="p-1 text-gray-400 hover:text-brand-green">
          <ChevronRight size={16} />
        </button>
      </div>
    </div>
  );
}

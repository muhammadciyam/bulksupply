"use client";

import Link from "next/link";
import { LayoutGrid, X } from "lucide-react";
import { categoryStyle } from "@/lib/category-style";

type Category = { id: string; name: string; slug: string; parentId: string | null };

// Bottom sheet opened from the mobile nav's "Category" button: a grid of icon tiles.
export function CategoryDrawer({
  categories,
  activeSlug,
  open,
  onClose,
}: {
  categories: Category[];
  activeSlug?: string;
  open: boolean;
  onClose: () => void;
}) {
  if (!open) return null;

  const topLevel = categories.filter((c) => !c.parentId);
  const active = categories.find((c) => c.slug === activeSlug);
  const parent = active?.parentId ? categories.find((c) => c.id === active.parentId) : active;
  const subs = parent ? categories.filter((c) => c.parentId === parent.id) : [];

  const tileClass = (on: boolean) =>
    `flex flex-col items-center gap-1 rounded-xl border p-2 text-center transition-colors ${
      on ? "border-brand-green bg-brand-green/5" : "border-gray-100 bg-white active:bg-gray-50"
    }`;

  return (
    <div className="fixed inset-0 z-50 flex items-end" onClick={onClose} role="dialog" aria-modal="true" aria-label="Categories">
      <div className="absolute inset-0 bg-black/40" />
      <div
        className="relative w-full max-h-[80vh] overflow-y-auto rounded-t-2xl bg-gray-50 px-4 pb-8 pt-2"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mx-auto mb-2 h-1 w-10 rounded-full bg-gray-300" />
        <div className="mb-3 flex items-center justify-between">
          <h3 className="font-semibold text-brand-navy">Shop by category</h3>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="flex h-8 w-8 items-center justify-center rounded-full bg-white text-gray-500 shadow-sm"
          >
            <X size={18} />
          </button>
        </div>

        <div className="grid grid-cols-3 gap-1.5 min-[400px]:grid-cols-4 sm:grid-cols-5">
          <Link href="/" onClick={onClose} className={tileClass(!activeSlug)}>
            <span
              className={`flex h-9 w-9 items-center justify-center rounded-full ${
                !activeSlug ? "bg-brand-green text-white" : "bg-gray-100 text-gray-500"
              }`}
            >
              <LayoutGrid size={17} />
            </span>
            <span className={`text-[11px] leading-tight ${!activeSlug ? "font-semibold text-brand-green" : "text-gray-700"}`}>
              All Products
            </span>
          </Link>
          {topLevel.map((c) => {
            const on = parent?.id === c.id;
            const { Icon, chip } = categoryStyle(c.name);
            return (
              // Tapping the open category again goes back to All Products.
              <Link key={c.id} href={on ? "/" : `/?category=${c.slug}`} onClick={onClose} className={tileClass(on)}>
                <span className={`flex h-9 w-9 items-center justify-center rounded-full ${chip}`}>
                  <Icon size={17} />
                </span>
                <span className={`text-[11px] leading-tight ${on ? "font-semibold text-brand-green" : "text-gray-700"}`}>
                  {c.name}
                </span>
              </Link>
            );
          })}
        </div>

        {subs.length > 0 && parent && (
          <div className="mt-4">
            <p className="mb-2 text-xs font-semibold uppercase tracking-wider text-gray-400">In {parent.name}</p>
            <div className="flex flex-wrap gap-2">
              {subs.map((s) => {
                const { Icon: SubIcon, chip: subChip } = categoryStyle(s.name);
                const on = activeSlug === s.slug;
                return (
                  <Link
                    key={s.id}
                    href={`/?category=${s.slug}`}
                    onClick={onClose}
                    className={`flex items-center gap-1.5 rounded-full border py-1 pl-1 pr-3 text-xs ${
                      on ? "border-brand-green bg-brand-green text-white" : "border-gray-200 bg-white text-gray-700"
                    }`}
                  >
                    <span
                      className={`flex h-6 w-6 items-center justify-center rounded-full ${on ? "bg-white/20 text-white" : subChip}`}
                    >
                      <SubIcon size={12} />
                    </span>
                    {s.name}
                  </Link>
                );
              })}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

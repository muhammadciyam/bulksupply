"use client";

import { useEffect, useRef } from "react";
import Link from "next/link";
import { LayoutGrid } from "lucide-react";
import { categoryStyle } from "@/lib/category-style";

type Category = { id: string; name: string; slug: string; parentId: string | null };

// Phones: a swipeable row of category chips, always visible above the products.
// When the active category has subcategories, a second, smaller row shows them.
export function MobileCategoryFilterClient({
  categories,
  activeSlug,
}: {
  categories: Category[];
  activeSlug?: string;
}) {
  const activeRef = useRef<HTMLAnchorElement>(null);

  // Bring the selected chip into view after navigating.
  useEffect(() => {
    activeRef.current?.scrollIntoView({ inline: "center", block: "nearest", behavior: "smooth" });
  }, [activeSlug]);

  const topLevel = categories.filter((c) => !c.parentId);
  const active = categories.find((c) => c.slug === activeSlug);
  const parent = active?.parentId ? categories.find((c) => c.id === active.parentId) : active;
  const subs = parent ? categories.filter((c) => c.parentId === parent.id) : [];

  const chipClass = (on: boolean) =>
    `flex shrink-0 snap-start items-center gap-1.5 rounded-full border py-1 pl-1 pr-3 text-xs font-medium transition-colors ${
      on ? "border-brand-green bg-brand-green text-white shadow-sm" : "border-gray-200 bg-white text-gray-700 active:bg-gray-50"
    }`;

  return (
    <div className="md:hidden space-y-2">
      <nav
        aria-label="Categories"
        className="-mx-4 flex snap-x gap-2 overflow-x-auto px-4 pb-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
      >
        <Link href="/" ref={!activeSlug ? activeRef : undefined} className={chipClass(!activeSlug)}>
          <span
            className={`flex h-7 w-7 items-center justify-center rounded-full ${
              !activeSlug ? "bg-white/20 text-white" : "bg-gray-100 text-gray-500"
            }`}
          >
            <LayoutGrid size={14} />
          </span>
          All
        </Link>
        {topLevel.map((c) => {
          const on = parent?.id === c.id;
          const { Icon, chip } = categoryStyle(c.name);
          return (
            <Link
              key={c.id}
              href={`/?category=${c.slug}`}
              ref={on ? activeRef : undefined}
              aria-current={activeSlug === c.slug ? "page" : undefined}
              className={chipClass(on)}
            >
              <span className={`flex h-7 w-7 items-center justify-center rounded-full ${on ? "bg-white/20 text-white" : chip}`}>
                <Icon size={14} />
              </span>
              <span className="whitespace-nowrap">{c.name}</span>
            </Link>
          );
        })}
      </nav>

      {subs.length > 0 && parent && (
        <nav
          aria-label={`${parent.name} subcategories`}
          className="-mx-4 flex gap-1.5 overflow-x-auto px-4 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
        >
          <Link
            href={`/?category=${parent.slug}`}
            className={`shrink-0 rounded-full px-3 py-1 text-xs ${
              activeSlug === parent.slug ? "bg-brand-green/10 font-semibold text-brand-green" : "bg-gray-100 text-gray-600"
            }`}
          >
            All {parent.name}
          </Link>
          {subs.map((s) => (
            <Link
              key={s.id}
              href={`/?category=${s.slug}`}
              aria-current={activeSlug === s.slug ? "page" : undefined}
              className={`shrink-0 whitespace-nowrap rounded-full px-3 py-1 text-xs ${
                activeSlug === s.slug ? "bg-brand-green/10 font-semibold text-brand-green" : "bg-gray-100 text-gray-600"
              }`}
            >
              {s.name}
            </Link>
          ))}
        </nav>
      )}
    </div>
  );
}

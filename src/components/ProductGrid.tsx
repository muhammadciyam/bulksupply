"use client";

import { useEffect, useMemo, useState } from "react";
import { useSearchParams } from "next/navigation";
import { ProductCard } from "./ProductCard";
import {
  filterProducts,
  matchesSearch,
  searchTerms,
  type StorefrontProduct,
  type StorefrontSnapshot,
} from "@/lib/storefront";

const CACHE_KEY = "bulksupply:catalogue:v1";
const SYNC_INTERVAL_MS = 60_000;

function readCache(): { snapshot: StorefrontSnapshot; raw: string } | null {
  try {
    const raw = localStorage.getItem(CACHE_KEY);
    if (!raw) return null;
    const snapshot = JSON.parse(raw) as StorefrontSnapshot;
    if (!Array.isArray(snapshot?.products) || !Array.isArray(snapshot?.categories)) return null;
    return { snapshot, raw };
  } catch {
    return null;
  }
}

function writeCache(raw: string) {
  try {
    localStorage.setItem(CACHE_KEY, raw);
  } catch {
    // Storage full or blocked (private mode): the page still works from the server.
  }
}

type SortKey = "featured" | "price-asc" | "price-desc" | "name";

const SORT_LABELS: Record<SortKey, string> = {
  featured: "Featured",
  "price-asc": "Price: low to high",
  "price-desc": "Price: high to low",
  name: "Name: A to Z",
};

// Price shown on the card: the first photo's own price if it has one, else the main unit's.
function cardPrice(p: StorefrontProduct): number {
  return p.images[0]?.price ?? p.units[0]?.price ?? 0;
}

function sortProducts(list: StorefrontProduct[], sort: SortKey): StorefrontProduct[] {
  if (sort === "featured") return list;
  const out = [...list];
  if (sort === "price-asc") out.sort((a, b) => cardPrice(a) - cardPrice(b));
  else if (sort === "price-desc") out.sort((a, b) => cardPrice(b) - cardPrice(a));
  else out.sort((a, b) => a.name.localeCompare(b.name));
  return out;
}

export function ProductGrid({ initialProducts }: { initialProducts: StorefrontProduct[] }) {
  const searchParams = useSearchParams();
  const q = searchParams.get("q") ?? "";
  const category = searchParams.get("category") ?? "";
  const [snapshot, setSnapshot] = useState<StorefrontSnapshot | null>(null);
  const [sort, setSort] = useState<SortKey>("featured");

  // Show the catalogue saved on this device straight away, then sync it with
  // the server now, whenever the tab comes back into view or the device
  // reconnects, and every minute while the page is open.
  useEffect(() => {
    let cancelled = false;
    let lastRaw = "";
    let inFlight = false;

    const cached = readCache();
    if (cached) {
      lastRaw = cached.raw;
      // Must run after hydration: localStorage isn't available during the server render.
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setSnapshot(cached.snapshot);
    }

    async function sync() {
      if (inFlight || document.visibilityState === "hidden") return;
      inFlight = true;
      try {
        const res = await fetch("/api/products", { cache: "no-store" });
        if (!res.ok) return;
        const raw = await res.text();
        if (cancelled || raw === lastRaw) return;
        lastRaw = raw;
        setSnapshot(JSON.parse(raw) as StorefrontSnapshot);
        writeCache(raw);
      } catch {
        // Offline or server error: keep showing what we have.
      } finally {
        inFlight = false;
      }
    }

    sync();
    const onVisible = () => document.visibilityState === "visible" && sync();
    document.addEventListener("visibilitychange", onVisible);
    window.addEventListener("online", sync);
    const timer = setInterval(sync, SYNC_INTERVAL_MS);
    return () => {
      cancelled = true;
      document.removeEventListener("visibilitychange", onVisible);
      window.removeEventListener("online", sync);
      clearInterval(timer);
    };
  }, []);

  const products = useMemo(() => {
    if (snapshot) return sortProducts(filterProducts(snapshot, { q, category }), sort);
    // Until the device copy is ready, use the server's list (already filtered
    // by category) and narrow it by the live search text.
    const terms = searchTerms(q);
    return sortProducts(
      initialProducts.filter((p) => matchesSearch(p, terms)),
      sort
    );
  }, [snapshot, initialProducts, q, category, sort]);

  return (
    <>
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        {q.trim() ? (
          <p className="text-sm text-gray-500">
            {products.length} result{products.length === 1 ? "" : "s"} for{" "}
            <span className="font-semibold text-gray-800">&quot;{q.trim()}&quot;</span>
          </p>
        ) : (
          <h2 className="flex items-center gap-2 text-base font-bold text-brand-navy">
            {category ? "Products" : "All products"}
            <span className="rounded-full bg-brand-green/10 px-2 py-0.5 text-[11px] font-semibold text-brand-green">
              {products.length}
            </span>
          </h2>
        )}
        <label className="flex items-center gap-2 text-xs text-gray-500">
          Sort
          <select
            value={sort}
            onChange={(e) => setSort(e.target.value as SortKey)}
            className="rounded-md border border-gray-200 bg-white px-2 py-1.5 text-xs font-medium text-gray-700 focus:outline-none focus:ring-2 focus:ring-brand-green/30"
          >
            {(Object.keys(SORT_LABELS) as SortKey[]).map((k) => (
              <option key={k} value={k}>
                {SORT_LABELS[k]}
              </option>
            ))}
          </select>
        </label>
      </div>
      {products.length === 0 ? (
        <div className="rounded-xl border border-dashed border-gray-200 bg-white py-16 text-center">
          <p className="font-semibold text-gray-700">No products found</p>
          <p className="mt-1 text-sm text-gray-400">Try another search or category.</p>
        </div>
      ) : (
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 2xl:grid-cols-6 gap-3 sm:gap-4">
          {products.map((p) => (
            <ProductCard key={p.id} product={p} />
          ))}
        </div>
      )}
    </>
  );
}

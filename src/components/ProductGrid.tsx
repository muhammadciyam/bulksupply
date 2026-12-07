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

export function ProductGrid({ initialProducts }: { initialProducts: StorefrontProduct[] }) {
  const searchParams = useSearchParams();
  const q = searchParams.get("q") ?? "";
  const category = searchParams.get("category") ?? "";
  const [snapshot, setSnapshot] = useState<StorefrontSnapshot | null>(null);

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
    if (snapshot) return filterProducts(snapshot, { q, category });
    // Until the device copy is ready, use the server's list (already filtered
    // by category) and narrow it by the live search text.
    const terms = searchTerms(q);
    return initialProducts.filter((p) => matchesSearch(p, terms));
  }, [snapshot, initialProducts, q, category]);

  return (
    <>
      {q.trim() && (
        <p className="text-sm text-gray-500 mb-3">
          {products.length} result{products.length === 1 ? "" : "s"} for{" "}
          <span className="font-semibold">&quot;{q.trim()}&quot;</span>
        </p>
      )}
      {products.length === 0 ? (
        <p className="text-gray-400 text-sm py-12 text-center">No products found.</p>
      ) : (
        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 xl:grid-cols-7 2xl:grid-cols-8 gap-3">
          {products.map((p) => (
            <ProductCard key={p.id} product={p} />
          ))}
        </div>
      )}
    </>
  );
}

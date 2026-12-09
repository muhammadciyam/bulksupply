"use client";

import { useState } from "react";
import Link from "next/link";
import Image from "next/image";
import { ChevronRight, Package, Search } from "lucide-react";
import { formatMVR, STOCK_BADGE } from "@/lib/format";

export type ProductRow = {
  id: string;
  name: string;
  sku: string;
  categoryId: string;
  categoryName: string;
  extraCategoryIds?: string[];
  extraCategoryNames?: string[];
  imageUrl: string | null;
  imageCount: number;
  price: number | null;
  priceByPhoto?: boolean;
  unitLabel: string | null;
  unitCount: number;
  stock: number | null;
  stockStatus: string;
};

function StatusBadge({ status }: { status: string }) {
  const badge = STOCK_BADGE[status];
  return badge?.label ? (
    <span className={`whitespace-nowrap rounded px-2 py-0.5 text-[10px] font-bold ${badge.className}`}>{badge.label}</span>
  ) : (
    <span className="whitespace-nowrap rounded bg-green-50 px-2 py-0.5 text-[10px] font-bold text-brand-green">In Stock</span>
  );
}

function Thumb({ url, size }: { url: string | null; size: number }) {
  return (
    <div
      className="relative flex shrink-0 items-center justify-center overflow-hidden rounded-lg border border-gray-100 bg-gray-50"
      style={{ width: size, height: size }}
    >
      {url ? (
        <Image src={url} alt="" fill className="object-cover" sizes={`${size}px`} />
      ) : (
        <Package className="text-gray-300" size={size / 2.5} strokeWidth={1.2} />
      )}
    </div>
  );
}

function Price({ p }: { p: ProductRow }) {
  if (p.price == null) return <span className="text-gray-300">-</span>;
  return (
    <span className="whitespace-nowrap">
      {p.priceByPhoto && <span className="text-xs text-gray-400">from </span>}
      MVR {formatMVR(p.price)}
      {p.priceByPhoto ? (
        <span className="text-xs text-gray-400"> · by photo</span>
      ) : (
        p.unitLabel && <span className="text-xs text-gray-400"> / {p.unitLabel}</span>
      )}
      {p.unitCount > 1 && <span className="text-xs text-gray-400"> +{p.unitCount - 1}</span>}
    </span>
  );
}

export function ProductList({
  products,
  categories,
}: {
  products: ProductRow[];
  categories: { id: string; name: string }[];
}) {
  const [query, setQuery] = useState("");
  const [categoryId, setCategoryId] = useState("");

  const q = query.trim().toLowerCase();
  const visible = products.filter(
    (p) =>
      (!categoryId || p.categoryId === categoryId || (p.extraCategoryIds ?? []).includes(categoryId)) &&
      (!q || p.name.toLowerCase().includes(q) || p.sku.toLowerCase().includes(q))
  );

  return (
    <div className="space-y-3">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
        <div className="relative w-full sm:max-w-xs">
          <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search name or SKU"
            className="w-full rounded-lg border border-gray-200 bg-white py-2 pl-9 pr-3 text-base sm:text-sm"
          />
        </div>
        <div className="flex items-center gap-2">
          <select
            value={categoryId}
            onChange={(e) => setCategoryId(e.target.value)}
            aria-label="Filter by category"
            className="min-w-0 flex-1 rounded-lg border border-gray-200 bg-white px-3 py-2 text-base sm:flex-none sm:text-sm"
          >
            <option value="">All categories</option>
            {categories.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
          <span className="shrink-0 text-xs text-gray-400">
            {visible.length} of {products.length}
          </span>
        </div>
      </div>

      {visible.length === 0 && (
        <div className="rounded-lg border border-gray-200 bg-white px-3 py-10 text-center text-sm text-gray-400">
          No products match.
        </div>
      )}

      {/* Phones: tappable cards */}
      <ul className="space-y-2 md:hidden">
        {visible.map((p) => (
          <li key={p.id}>
            <Link
              href={`/admin/products/${p.id}`}
              className="flex items-center gap-3 rounded-xl border border-gray-200 bg-white p-3 shadow-sm active:bg-gray-50"
            >
              <Thumb url={p.imageUrl} size={64} />
              <div className="min-w-0 flex-1">
                <p className="font-medium leading-snug text-gray-800">{p.name}</p>
                <p className="truncate text-xs text-gray-400">
                  {p.sku} · {p.categoryName}
                  {(p.extraCategoryNames?.length ?? 0) > 0 && (
                    <span className="text-gray-400" title={`Also in: ${p.extraCategoryNames!.join(", ")}`}>
                      {" "}+{p.extraCategoryNames!.length} more
                    </span>
                  )}
                </p>
                <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-gray-700">
                  <Price p={p} />
                  <span className="text-xs text-gray-500">Stock: {p.stock ?? "-"}</span>
                  <StatusBadge status={p.stockStatus} />
                </div>
              </div>
              <ChevronRight size={18} className="shrink-0 text-gray-300" />
            </Link>
          </li>
        ))}
      </ul>

      {/* Tablets and desktops: table */}
      {visible.length > 0 && (
        <div className="hidden overflow-hidden rounded-lg border border-gray-200 bg-white md:block">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-gray-100 text-left text-xs text-gray-400">
                <th className="px-3 py-2.5 font-normal">Product</th>
                <th className="px-3 py-2.5 font-normal">Price</th>
                <th className="px-3 py-2.5 font-normal">Stock</th>
                <th className="px-3 py-2.5 font-normal"></th>
              </tr>
            </thead>
            <tbody>
              {visible.map((p) => (
                <tr key={p.id} className="group border-b border-gray-50 hover:bg-gray-50">
                  <td className="px-3 py-2.5">
                    <Link href={`/admin/products/${p.id}`} className="flex items-center gap-3">
                      <Thumb url={p.imageUrl} size={44} />
                      <div className="min-w-0">
                        <p className="font-medium leading-snug text-gray-800 group-hover:text-brand-green">{p.name}</p>
                        <p className="text-xs text-gray-400">
                          {p.sku} · {p.categoryName}
                  {(p.extraCategoryNames?.length ?? 0) > 0 && (
                    <span className="text-gray-400" title={`Also in: ${p.extraCategoryNames!.join(", ")}`}>
                      {" "}+{p.extraCategoryNames!.length} more
                    </span>
                  )}
                          {p.imageCount > 1 && ` · ${p.imageCount} photos`}
                        </p>
                      </div>
                    </Link>
                  </td>
                  <td className="px-3 py-2.5 text-gray-700">
                    <Price p={p} />
                  </td>
                  <td className="px-3 py-2.5">
                    <div className="flex items-center gap-2">
                      <span className="w-8 text-right text-gray-700">{p.stock ?? "-"}</span>
                      <StatusBadge status={p.stockStatus} />
                    </div>
                  </td>
                  <td className="px-3 py-2.5 text-right">
                    <Link
                      href={`/admin/products/${p.id}`}
                      className="rounded-md border border-gray-200 px-3 py-1 text-xs font-medium text-brand-green hover:border-brand-green"
                    >
                      Edit
                    </Link>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

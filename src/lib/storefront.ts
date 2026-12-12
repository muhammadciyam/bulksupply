import type { ProductCardData } from "@/components/ProductCard";
import { isVariantOutOfStock } from "@/lib/variant-stock";
import type { StoreDeal } from "@/lib/deals";

// Shared (client-safe) storefront shapes and filtering. The same product list is
// rendered by the server and cached in the browser, so both sides filter alike.

// categoryIds = main category + any extra categories the product is listed under.
export type StorefrontProduct = ProductCardData & { categoryId: string; categoryIds?: string[] };
export type StorefrontCategory = { id: string; slug: string; parentId: string | null };

export type StorefrontSnapshot = {
  products: StorefrontProduct[];
  categories: StorefrontCategory[];
};

type ProductRow = {
  id: string;
  name: string;
  slug: string;
  sku: string;
  stockStatus: string;
  categoryId: string;
  extraCategories?: { categoryId: string }[];
  videoUrl: string | null;
  units: { label: string; packSize: string; price: number; gstApplicable: boolean; gstRate: number | null }[];
  images: { id: string; imageUrl: string; label: string | null; price: number | null; outOfStock: boolean; stockQty: number | null }[];
};

// Only public fields: never ship cost prices or other internal unit data to the browser.
export function toStorefrontProduct(p: ProductRow): StorefrontProduct {
  return {
    id: p.id,
    name: p.name,
    slug: p.slug,
    sku: p.sku,
    stockStatus: p.stockStatus,
    categoryId: p.categoryId,
    categoryIds: [p.categoryId, ...(p.extraCategories ?? []).map((c) => c.categoryId)],
    videoUrl: p.videoUrl,
    units: p.units.map((u) => ({
      label: u.label,
      packSize: u.packSize,
      price: u.price,
      gstRate: u.gstApplicable ? (u.gstRate ?? 0) : 0,
    })),
    images: p.images.map((img) => ({
      id: img.id,
      url: img.imageUrl,
      label: img.label,
      price: img.price,
      outOfStock: isVariantOutOfStock(img),
      stockQty: img.stockQty,
    })),
  };
}

// Adds each product's star rating (when it has reviews) for the cards.
export function withRatings<T extends { id: string }>(
  products: T[],
  ratings: Record<string, { avg: number; count: number }>
): T[] {
  return products.map((p) => (ratings[p.id] ? { ...p, rating: ratings[p.id] } : p));
}

// Adds each product's current (or next) deal.
export function withDeals<T extends { id: string }>(products: T[], deals: Record<string, StoreDeal>): T[] {
  return products.map((p) => (deals[p.id] ? { ...p, deal: deals[p.id] } : p));
}

export function searchTerms(q: string | null | undefined): string[] {
  return (q ?? "").trim().toLowerCase().split(/\s+/).filter(Boolean);
}

// Every word must appear in the name or SKU, case-insensitive, in any order.
export function matchesSearch(p: { name: string; sku: string }, terms: string[]): boolean {
  if (terms.length === 0) return true;
  const name = p.name.toLowerCase();
  const sku = p.sku.toLowerCase();
  return terms.every((t) => name.includes(t) || sku.includes(t));
}

// The category ids a slug covers: a parent category includes its subcategories.
// Returns null for "all categories" and an empty set for an unknown slug.
export function categoryIdsFor(slug: string | null | undefined, categories: StorefrontCategory[]): Set<string> | null {
  if (!slug) return null;
  const matched = categories.find((c) => c.slug === slug);
  if (!matched) return new Set();
  return new Set([matched.id, ...categories.filter((c) => c.parentId === matched.id).map((c) => c.id)]);
}

export function filterProducts(
  snapshot: StorefrontSnapshot,
  { q, category }: { q?: string | null; category?: string | null }
): StorefrontProduct[] {
  const terms = searchTerms(q);
  const ids = categoryIdsFor(category, snapshot.categories);
  // Older device copies may lack categoryIds; fall back to the main category.
  return snapshot.products.filter(
    (p) => (!ids || (p.categoryIds ?? [p.categoryId]).some((id) => ids.has(id))) && matchesSearch(p, terms)
  );
}

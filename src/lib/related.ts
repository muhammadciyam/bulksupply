import type { StorefrontProduct } from "@/lib/storefront";

type Category = { id: string; parentId: string | null };

// Words that say nothing about what a product is.
const STOP = new Set([
  "and", "with", "for", "the", "of", "in", "x", "pcs", "pc", "pack", "set", "s",
  "ml", "ltr", "l", "g", "kg", "gm", "oz", "inch", "cm", "m",
]);

function words(name: string): string[] {
  return name
    .toLowerCase()
    .replace(/[()'’]/g, " ")
    .split(/[^a-z0-9]+/)
    // drop sizes/counts such as 200ml, 45g, 80s, 2 and stop words
    .filter((w) => w.length > 1 && !/^\d/.test(w) && !STOP.has(w));
}

// Treat plural/singular as the same word (wipes ~ wipe, diapers ~ diaper).
const stem = (w: string) => (w.length > 3 && w.endsWith("s") ? w.slice(0, -1) : w);

export type RelatedReason = "Same brand" | "Similar" | "Same category";

/**
 * Ranks other products by how related they are to `product`:
 * same brand (first word of the name), shared name words, same main category,
 * any shared category, then a sibling category under the same parent.
 * Out-of-stock items sink to the bottom; rating breaks ties.
 */
export function rankRelated(
  product: StorefrontProduct,
  all: StorefrontProduct[],
  categories: Category[],
  limit = 10
): { product: StorefrontProduct; reason: RelatedReason }[] {
  const parentOf = new Map(categories.map((c) => [c.id, c.parentId]));
  const cats = (p: StorefrontProduct) => p.categoryIds ?? [p.categoryId];

  const myWords = words(product.name);
  const myStems = new Set(myWords.map(stem));
  const myBrand = myWords[0] ? stem(myWords[0]) : null;
  const myCats = new Set(cats(product));
  const myParents = new Set(cats(product).map((id) => parentOf.get(id) ?? id));

  const scored = [];
  for (const p of all) {
    if (p.id === product.id) continue;

    const theirWords = words(p.name);
    const theirStems = new Set(theirWords.map(stem));
    const sameBrand = !!myBrand && !!theirWords[0] && stem(theirWords[0]) === myBrand;
    let shared = 0;
    for (const w of theirStems) if (myStems.has(w)) shared++;
    // brand is counted on its own below
    if (sameBrand) shared--;

    const sameMain = p.categoryId === product.categoryId;
    const sharesCat = cats(p).some((id) => myCats.has(id));
    const sameFamily = cats(p).some((id) => myParents.has(parentOf.get(id) ?? id));

    if (!sameBrand && shared <= 0 && !sharesCat && !sameFamily) continue;

    let score = 0;
    if (sameBrand) score += 40;
    score += Math.min(shared, 4) * 15;
    if (sameMain) score += 35;
    else if (sharesCat) score += 25;
    else if (sameFamily) score += 10;
    if (p.stockStatus === "OUT_OF_STOCK") score -= 60;
    score += (p.rating?.avg ?? 0) / 2;

    const reason: RelatedReason = sameBrand ? "Same brand" : shared > 0 ? "Similar" : "Same category";
    scored.push({ product: p, reason, score });
  }

  return scored
    .sort((a, b) => b.score - a.score || a.product.name.localeCompare(b.product.name))
    .slice(0, limit)
    .map(({ product, reason }) => ({ product, reason }));
}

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
 * same brand (first word of the name), shared name words weighted by rarity,
 * same main category, any shared category, then a sibling category under the same parent.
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

  // Words found in many product names ("fresh", "pack") say less than rare ones
  // ("basmati", "uht"), so each shared word is weighted by how rare it is.
  const docFreq = new Map<string, number>();
  for (const p of all) for (const w of new Set(words(p.name).map(stem))) docFreq.set(w, (docFreq.get(w) ?? 0) + 1);
  const weight = (w: string) => Math.log((all.length + 1) / (docFreq.get(w) ?? 1));
  const maxWeight = Math.log(all.length + 1) || 1;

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
    // brand is counted on its own below
    let nameMatch = 0;
    for (const w of theirStems) if (myStems.has(w) && !(sameBrand && w === myBrand)) nameMatch += weight(w) / maxWeight;

    const sameMain = p.categoryId === product.categoryId;
    const sharesCat = cats(p).some((id) => myCats.has(id));
    const sameFamily = cats(p).some((id) => myParents.has(parentOf.get(id) ?? id));

    if (!sameBrand && nameMatch < 0.25 && !sharesCat && !sameFamily) continue;

    let score = 0;
    // A brand match counts fully only inside this product's category, so a "Golden"
    // rice page shows other rice first, not Golden milk from another aisle.
    if (sameBrand) score += sharesCat ? 30 : sameFamily ? 15 : 8;
    score += Math.min(nameMatch, 3) * 25;
    if (sameMain) score += 35;
    else if (sharesCat) score += 25;
    else if (sameFamily) score += 10;
    if (p.stockStatus === "OUT_OF_STOCK") score -= 60;
    score += (p.rating?.avg ?? 0) / 2;

    const reason: RelatedReason = sameBrand ? "Same brand" : nameMatch >= 0.4 ? "Similar" : "Same category";
    scored.push({ product: p, reason, score });
  }

  return scored
    .sort((a, b) => b.score - a.score || a.product.name.localeCompare(b.product.name))
    .slice(0, limit)
    .map(({ product, reason }) => ({ product, reason }));
}

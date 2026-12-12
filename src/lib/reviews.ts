import { unstable_cache } from "next/cache";
import { prisma } from "./prisma";

export type RatingSummary = { avg: number; count: number };

// Average stars and review count per product, for the product cards.
// Cached; review changes invalidate the "reviews" tag.
export const getRatingSummaries = unstable_cache(
  async (): Promise<Record<string, RatingSummary>> => {
    const rows = await prisma.productReview.groupBy({
      by: ["productId"],
      _avg: { rating: true },
      _count: { _all: true },
    });
    const out: Record<string, RatingSummary> = {};
    for (const r of rows) out[r.productId] = { avg: Math.round((r._avg.rating ?? 0) * 10) / 10, count: r._count._all };
    return out;
  },
  ["product-rating-summaries"],
  { tags: ["reviews"], revalidate: 300 }
);

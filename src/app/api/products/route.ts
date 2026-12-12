import { NextResponse } from "next/server";
import { getCategories, getStorefrontProducts } from "@/lib/cached-data";
import { toStorefrontProduct, withRatings, type StorefrontSnapshot } from "@/lib/storefront";
import { getRatingSummaries } from "@/lib/reviews";

// The full public catalogue, which the browser keeps on the device and re-syncs
// from here. Reads go through the server's data cache (invalidated when admins
// edit products), so frequent syncs don't hit the database each time.
export async function GET() {
  const [products, categories, ratings] = await Promise.all([
    getStorefrontProducts({}),
    getCategories(),
    getRatingSummaries(),
  ]);

  const body: StorefrontSnapshot = {
    products: withRatings(products.map(toStorefrontProduct), ratings),
    categories: categories.map((c) => ({ id: c.id, slug: c.slug, parentId: c.parentId })),
  };

  return NextResponse.json(body, { headers: { "Cache-Control": "no-store" } });
}

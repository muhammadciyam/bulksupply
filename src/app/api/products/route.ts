import { NextResponse } from "next/server";
import { getCategories, getStorefrontProducts } from "@/lib/cached-data";
import { toStorefrontProduct, type StorefrontSnapshot } from "@/lib/storefront";

// The full public catalogue, which the browser keeps on the device and re-syncs
// from here. Reads go through the server's data cache (invalidated when admins
// edit products), so frequent syncs don't hit the database each time.
export async function GET() {
  const [products, categories] = await Promise.all([getStorefrontProducts({}), getCategories()]);

  const body: StorefrontSnapshot = {
    products: products.map(toStorefrontProduct),
    categories: categories.map((c) => ({ id: c.id, slug: c.slug, parentId: c.parentId })),
  };

  return NextResponse.json(body, { headers: { "Cache-Control": "no-store" } });
}

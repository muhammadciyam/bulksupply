import { Suspense } from "react";
import { Header } from "@/components/Header";
import { Logo } from "@/components/Logo";
import { CategorySidebar } from "@/components/CategorySidebar";
import { MobileCategoryFilter } from "@/components/MobileCategoryFilter";
import { BannerCarousel } from "@/components/BannerCarousel";
import { ProductGrid } from "@/components/ProductGrid";
import { getStorefrontProducts, getBannerImages, getCategories } from "@/lib/cached-data";
import { filterProducts, toStorefrontProduct, withDeals, withRatings } from "@/lib/storefront";
import { getRatingSummaries } from "@/lib/reviews";
import { getStorefrontDeals } from "@/lib/deals-server";
import { DealStrips } from "@/components/DealStrips";

export default async function Home({
  searchParams,
}: {
  searchParams: Promise<{ category?: string; q?: string }>;
}) {
  const { category, q } = await searchParams;

  // Load the whole catalogue (the same cached list /api/products serves) and
  // filter it exactly as the browser does, so first paint and the device copy agree.
  const [productRows, categories, bannerImageRows, ratings, deals] = await Promise.all([
    getStorefrontProducts({}),
    getCategories(),
    getBannerImages(),
    getRatingSummaries(),
    getStorefrontDeals(),
  ]);
  const allProducts = withDeals(withRatings(productRows.map(toStorefrontProduct), ratings), deals);
  const products = filterProducts(
    {
      products: allProducts,
      categories: categories.map((c) => ({ id: c.id, slug: c.slug, parentId: c.parentId })),
    },
    { q, category }
  );

  const imagesBySlot: string[][] = [[], [], [], []];
  for (const img of bannerImageRows) {
    imagesBySlot[img.slot - 1]?.push(img.imageUrl);
  }

  return (
    <div className="flex flex-col min-h-screen pb-16 md:pb-0">
      <Header activeQuery={q ?? ""} />
      <main className="max-w-[1600px] mx-auto w-full px-4 py-4 flex-1">
        <BannerCarousel imagesBySlot={imagesBySlot} />
        <div className="mt-4">
          <MobileCategoryFilter activeSlug={category} />
        </div>
        <div className="flex flex-col md:flex-row gap-6 mt-4 md:mt-6">
          <CategorySidebar activeSlug={category} />
          <section className="flex-1 min-w-0">
            {/* Deals lead the page, but step aside while browsing a category or searching. */}
            {!category && !q && <DealStrips products={allProducts.filter((p) => p.deal)} />}
            <Suspense>
              <ProductGrid initialProducts={products} />
            </Suspense>
          </section>
        </div>
      </main>
      <Footer />
    </div>
  );
}

function Footer() {
  return (
    <footer className="border-t border-gray-200 bg-white mt-8">
      <div className="max-w-[1600px] mx-auto px-4 py-6 flex flex-col items-center gap-3 text-xs text-gray-400 text-center">
        <Logo />
        <p>© {new Date().getFullYear()} Bulk Supply. All rights reserved.</p>
      </div>
    </footer>
  );
}

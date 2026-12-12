import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ChevronRight, Home } from "lucide-react";
import { auth } from "@/auth";
import { Header } from "@/components/Header";
import { ProductCard } from "@/components/ProductCard";
import { prisma } from "@/lib/prisma";
import { getCategories, getStorefrontProducts } from "@/lib/cached-data";
import { getRatingSummaries } from "@/lib/reviews";
import { toStorefrontProduct, withDeals, withRatings, type StorefrontProduct } from "@/lib/storefront";
import { getStorefrontDeals } from "@/lib/deals-server";
import { rankRelated, type RelatedReason } from "@/lib/related";
import { ProductDetail } from "./ProductDetail";
import { Reviews, type ReviewView } from "./Reviews";

type Params = { params: Promise<{ slug: string }> };

export async function generateMetadata({ params }: Params): Promise<Metadata> {
  const { slug } = await params;
  const p = await prisma.product.findUnique({
    where: { slug },
    select: { name: true, description: true, images: { orderBy: { sortOrder: "asc" }, take: 1, select: { imageUrl: true } } },
  });
  if (!p) return { title: "Product not found" };
  return {
    title: p.name,
    description: p.description?.slice(0, 160) ?? `Buy ${p.name} at Bulk Supply.`,
    openGraph: { title: p.name, images: p.images[0] ? [p.images[0].imageUrl] : undefined },
  };
}

export default async function ProductPage({ params }: Params) {
  const { slug } = await params;
  const [rows, categories, ratings, session, deals] = await Promise.all([
    getStorefrontProducts({}),
    getCategories(),
    getRatingSummaries(),
    auth(),
    getStorefrontDeals(),
  ]);
  const row = rows.find((p) => p.slug === slug);
  if (!row) notFound();

  const all = withDeals(withRatings(rows.map(toStorefrontProduct), ratings), deals);
  const product = all.find((p) => p.id === row.id)!;

  const [reviewRows, soldAgg] = await Promise.all([
    prisma.productReview.findMany({
      where: { productId: row.id },
      orderBy: { createdAt: "desc" },
      take: 200,
      select: {
        id: true,
        rating: true,
        comment: true,
        isVerified: true,
        createdAt: true,
        userId: true,
        user: { select: { firstName: true, lastName: true } },
      },
    }),
    prisma.orderItem.aggregate({
      where: { productId: row.id, order: { status: { not: "CANCELLED" } } },
      _sum: { quantity: true },
    }),
  ]);

  const userId = session?.user?.id;
  const reviews: ReviewView[] = reviewRows.map((r) => ({
    id: r.id,
    // First name and last initial only, for privacy.
    name: `${r.user.firstName} ${r.user.lastName && r.user.lastName !== "-" ? `${r.user.lastName.charAt(0)}.` : ""}`.trim(),
    rating: r.rating,
    comment: r.comment,
    isVerified: r.isVerified,
    date: r.createdAt.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" }),
    mine: r.userId === userId,
  }));

  // Breadcrumb: Home > parent category > category.
  const category = categories.find((c) => c.id === row.categoryId);
  const parent = category?.parentId ? categories.find((c) => c.id === category.parentId) : null;

  // Similar: scored by brand, shared name words and category closeness.
  const inStock = (p: StorefrontProduct) => p.stockStatus !== "OUT_OF_STOCK";
  const byRating = (a: StorefrontProduct, b: StorefrontProduct) => (b.rating?.avg ?? 0) - (a.rating?.avg ?? 0);
  const similar = rankRelated(product, all, categories, 10);
  const similarIds = new Set(similar.map((r) => r.product.id));
  const more = all
    .filter((p) => p.id !== row.id && inStock(p) && !similarIds.has(p.id))
    .sort(byRating)
    .slice(0, 12);

  const rating = ratings[row.id] ?? null;

  return (
    <div className="flex min-h-screen flex-col pb-32 sm:pb-16 md:pb-0">
      <Header />
      <main className="mx-auto w-full max-w-[1400px] flex-1 px-4 py-4 sm:py-6">
        <nav aria-label="Breadcrumb" className="mb-4 flex flex-wrap items-center gap-1 text-xs text-gray-500">
          <Link href="/" className="flex items-center gap-1 hover:text-brand-green">
            <Home size={13} /> Home
          </Link>
          {parent && (
            <>
              <ChevronRight size={12} className="text-gray-300" />
              <Link href={`/?category=${parent.slug}`} className="hover:text-brand-green">
                {parent.name}
              </Link>
            </>
          )}
          {category && (
            <>
              <ChevronRight size={12} className="text-gray-300" />
              <Link href={`/?category=${category.slug}`} className="hover:text-brand-green">
                {category.name}
              </Link>
            </>
          )}
          <ChevronRight size={12} className="text-gray-300" />
          <span className="max-w-[50vw] truncate text-gray-700">{row.name}</span>
        </nav>

        <ProductDetail
          product={product}
          description={row.description}
          categoryName={category?.name ?? null}
          rating={rating}
          sold={soldAgg._sum.quantity ?? 0}
        />

        <div className="mt-8">
          <Reviews
            productId={row.id}
            reviews={reviews}
            canReview={session?.user?.role === "CUSTOMER"}
            loggedIn={!!session?.user}
            isAdmin={session?.user?.role === "ADMIN"}
          />
        </div>

        {similar.length > 0 && (
          <SimilarStrip
            title="Similar products"
            href={category ? `/?category=${category.slug}` : "/"}
            seeAllLabel={category ? `All ${category.name}` : "See all"}
            items={similar}
          />
        )}
        {more.length > 0 && <ProductRow title="You may also like" href="/" products={more} />}
      </main>
    </div>
  );
}

function SimilarStrip({
  title,
  href,
  seeAllLabel,
  items,
}: {
  title: string;
  href: string;
  seeAllLabel: string;
  items: { product: StorefrontProduct; reason: RelatedReason }[];
}) {
  return (
    <section className="mt-10">
      <div className="mb-3 flex items-end justify-between gap-2">
        <h2 className="text-lg font-bold text-brand-navy">{title}</h2>
        <Link href={href} className="text-sm font-medium text-brand-green hover:underline">
          {seeAllLabel}
        </Link>
      </div>
      {/* One short row that scrolls sideways, so it never pushes the page down. */}
      <div className="-mx-4 flex snap-x snap-mandatory gap-3 overflow-x-auto px-4 pb-2 sm:gap-4 [scrollbar-width:thin]">
        {items.map(({ product, reason }) => (
          <div key={product.id} className="flex w-[44%] shrink-0 snap-start flex-col gap-1.5 sm:w-[30%] lg:w-[19%] xl:w-[15.5%]">
            <span
              className={`self-start rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                reason === "Same brand" ? "bg-brand-navy text-white" : reason === "Similar" ? "bg-brand-green text-white" : "bg-gray-100 text-gray-600"
              }`}
            >
              {reason}
            </span>
            <ProductCard product={product} />
          </div>
        ))}
      </div>
    </section>
  );
}

function ProductRow({ title, href, products }: { title: string; href: string; products: StorefrontProduct[] }) {
  return (
    <section className="mt-10">
      <div className="mb-3 flex items-end justify-between gap-2">
        <h2 className="text-lg font-bold text-brand-navy">{title}</h2>
        <Link href={href} className="text-sm font-medium text-brand-green hover:underline">
          See all
        </Link>
      </div>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-4 lg:grid-cols-5 xl:grid-cols-6">
        {products.map((p) => (
          <ProductCard key={p.id} product={p} />
        ))}
      </div>
    </section>
  );
}

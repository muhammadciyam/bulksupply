import type { Metadata } from "next";
import Link from "next/link";
import { Clock, Flame, Tag, Zap } from "lucide-react";
import { Header } from "@/components/Header";
import { ProductCard } from "@/components/ProductCard";
import { getStorefrontProducts } from "@/lib/cached-data";
import { getRatingSummaries } from "@/lib/reviews";
import { toStorefrontProduct, withDeals, withRatings } from "@/lib/storefront";
import { getStorefrontDeals, splitByDeal } from "@/lib/deals-server";

export const metadata: Metadata = {
  title: "Deals",
  description: "Flash deals and limited-time discounts at Bulk Supply.",
};

const TABS = [
  { key: "all", label: "All deals", icon: Tag },
  { key: "flash", label: "Flash deals", icon: Zap },
  { key: "limited", label: "Limited time", icon: Clock },
] as const;

export default async function DealsPage({ searchParams }: { searchParams: Promise<{ tab?: string }> }) {
  const { tab: rawTab } = await searchParams;
  const tab = TABS.some((t) => t.key === rawTab) ? rawTab! : "all";

  const [rows, ratings, deals] = await Promise.all([getStorefrontProducts({}), getRatingSummaries(), getStorefrontDeals()]);
  const { live, upcoming } = splitByDeal(withDeals(withRatings(rows.map(toStorefrontProduct), ratings), deals));
  const counts = {
    all: live.length,
    flash: live.filter((p) => p.deal!.kind === "FLASH").length,
    limited: live.filter((p) => p.deal!.kind === "LIMITED").length,
  };
  const shown = tab === "all" ? live : live.filter((p) => p.deal!.kind === (tab === "flash" ? "FLASH" : "LIMITED"));
  const maxOff = live.reduce((m, p) => Math.max(m, p.deal!.percent), 0);

  return (
    <div className="flex min-h-screen flex-col pb-16 md:pb-0">
      <Header />
      <main className="mx-auto w-full max-w-[1600px] flex-1 px-4 py-4">
        {/* Hero */}
        <section className="relative overflow-hidden rounded-2xl bg-gradient-to-r from-red-600 via-orange-500 to-amber-400 px-5 py-6 text-white sm:px-8 sm:py-8">
          <div className="pointer-events-none absolute -right-10 -top-10 h-48 w-48 rounded-full bg-white/10" />
          <div className="pointer-events-none absolute -bottom-16 right-24 h-40 w-40 rounded-full bg-yellow-300/20" />
          <p className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-widest text-yellow-200">
            <Flame size={14} className="fill-yellow-300" /> Deals of the day
          </p>
          <h1 className="mt-1 text-2xl font-extrabold italic tracking-tight sm:text-4xl">
            {maxOff > 0 ? `Save up to ${maxOff}%` : "Deals are on the way"}
          </h1>
          <p className="mt-1 max-w-xl text-sm text-white/90">
            Flash deals end fast and some have limited stock at the deal price. Grab them before the timer runs out.
          </p>
        </section>

        {/* Tabs */}
        <nav className="mt-4 flex gap-2 overflow-x-auto pb-1" aria-label="Deal types">
          {TABS.map(({ key, label, icon: Icon }) => {
            const active = key === tab;
            return (
              <Link
                key={key}
                href={key === "all" ? "/deals" : `/deals?tab=${key}`}
                aria-current={active ? "page" : undefined}
                className={`flex shrink-0 items-center gap-1.5 rounded-full px-4 py-2 text-sm font-semibold ring-1 transition ${
                  active
                    ? "bg-gray-900 text-white ring-gray-900"
                    : "bg-white text-gray-700 ring-gray-200 hover:ring-orange-300 hover:text-orange-600"
                }`}
              >
                <Icon size={15} className={active ? "text-yellow-300" : ""} />
                {label}
                <span className={`rounded-full px-1.5 text-xs ${active ? "bg-white/20" : "bg-gray-100 text-gray-500"}`}>
                  {counts[key]}
                </span>
              </Link>
            );
          })}
        </nav>

        {shown.length > 0 ? (
          <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 2xl:grid-cols-6">
            {shown.map((p) => (
              <ProductCard key={p.id} product={p} />
            ))}
          </div>
        ) : (
          <div className="mt-6 rounded-2xl border border-dashed border-gray-200 bg-white px-6 py-14 text-center">
            <Tag className="mx-auto text-gray-300" size={40} strokeWidth={1.4} />
            <p className="mt-3 font-semibold text-gray-800">No deals here right now</p>
            <p className="mt-1 text-sm text-gray-500">
              {upcoming > 0 ? `${upcoming} new deal${upcoming > 1 ? "s" : ""} starting soon. Check back shortly!` : "New deals are added often. Check back soon!"}
            </p>
            <Link href="/" className="mt-4 inline-block rounded-full bg-brand-green px-5 py-2 text-sm font-semibold text-white hover:bg-brand-green-dark">
              Browse all products
            </Link>
          </div>
        )}
        {shown.length > 0 && upcoming > 0 && (
          <p className="mt-4 text-center text-sm text-gray-500">
            + {upcoming} more deal{upcoming > 1 ? "s" : ""} starting soon
          </p>
        )}
      </main>
    </div>
  );
}

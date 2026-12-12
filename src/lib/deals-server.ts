import { unstable_cache } from "next/cache";
import { prisma } from "./prisma";
import { isDealLive, type StoreDeal } from "./deals";

type DealRow = {
  id: string;
  productId: string;
  kind: "FLASH" | "LIMITED";
  percent: number;
  startsAt: Date;
  endsAt: Date;
  maxQty: number | null;
  soldQty: number;
};

function toStoreDeal(d: DealRow): StoreDeal {
  return {
    id: d.id,
    kind: d.kind,
    percent: d.percent,
    startsAt: d.startsAt.toISOString(),
    endsAt: d.endsAt.toISOString(),
    maxQty: d.maxQty,
    soldQty: d.soldQty,
  };
}

// One deal per product: the biggest live discount, else the next one to start
// (so the shop switches it on at its start time without waiting for a refresh).
function pickDeals(rows: DealRow[], now: number): Record<string, StoreDeal> {
  const best: Record<string, StoreDeal> = {};
  for (const row of rows) {
    const deal = toStoreDeal(row);
    const current = best[row.productId];
    if (!current) {
      best[row.productId] = deal;
      continue;
    }
    const currentStart = Date.parse(current.startsAt);
    const currentPercent = current.percent;
    const dealStart = Date.parse(deal.startsAt);
    const live = isDealLive(deal, now);
    const currentLive = isDealLive(current, now);
    if (live && (!currentLive || deal.percent > currentPercent)) best[row.productId] = deal;
    else if (!live && !currentLive && dealStart < currentStart) best[row.productId] = deal;
  }
  return best;
}

const loadDealRows = unstable_cache(
  async () =>
    prisma.deal.findMany({
      // Not ended yet, and starting within the next day.
      where: { endsAt: { gt: new Date() }, startsAt: { lt: new Date(Date.now() + 24 * 3600 * 1000) } },
      orderBy: { endsAt: "asc" },
    }),
  ["storefront-deals"],
  { tags: ["deals"], revalidate: 60 }
);

// Deals for the storefront, keyed by productId. Cached; the browser re-checks
// the start / end times itself, and checkout always re-reads the database.
export async function getStorefrontDeals(): Promise<Record<string, StoreDeal>> {
  const rows = await loadDealRows();
  // The cache round-trips through JSON, so dates may come back as strings.
  const normalized = rows.map((r) => ({ ...r, startsAt: new Date(r.startsAt), endsAt: new Date(r.endsAt) }));
  return pickDeals(normalized, Date.now());
}

// Live deals straight from the database, for pricing an order.
export async function getLiveDealsFor(productIds: string[]): Promise<Record<string, StoreDeal>> {
  if (productIds.length === 0) return {};
  const now = new Date();
  const rows = await prisma.deal.findMany({
    where: { productId: { in: productIds }, startsAt: { lte: now }, endsAt: { gt: now } },
  });
  const picked = pickDeals(rows, now.getTime());
  for (const id of Object.keys(picked)) if (!isDealLive(picked[id], now.getTime())) delete picked[id];
  return picked;
}

// Products whose deal is live now, soonest-ending first, plus how many deals are
// still to start.
export function splitByDeal<T extends { deal?: StoreDeal }>(products: T[]) {
  const now = Date.now();
  const live = products
    .filter((p) => isDealLive(p.deal, now))
    .sort((a, b) => Date.parse(a.deal!.endsAt) - Date.parse(b.deal!.endsAt));
  const upcoming = products.filter((p) => p.deal && Date.parse(p.deal.startsAt) > now).length;
  return { live, upcoming };
}

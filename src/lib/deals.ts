// Client-safe deal helpers, shared by the storefront, the cart and checkout so
// every side prices a deal exactly the same way.

export type DealKind = "FLASH" | "LIMITED";

export type StoreDeal = {
  id: string;
  kind: DealKind;
  percent: number; // % off every unit / photo price of the product
  startsAt: string; // ISO
  endsAt: string; // ISO
  maxQty: number | null; // units available at the deal price; null = no cap
  soldQty: number;
};

export const DEAL_KIND_LABEL: Record<DealKind, string> = {
  FLASH: "Flash deal",
  LIMITED: "Limited-time deal",
};

// Live right now: started, not ended, and not sold out at the deal price.
export function isDealLive(deal: StoreDeal | null | undefined, now: number): deal is StoreDeal {
  if (!deal) return false;
  const start = Date.parse(deal.startsAt);
  const end = Date.parse(deal.endsAt);
  if (!(now >= start && now < end)) return false;
  return deal.maxQty == null || deal.soldQty < deal.maxQty;
}

// The discounted price, rounded to the laari (2 decimals).
export function dealPrice(price: number, percent: number): number {
  return Math.round(price * (100 - percent)) / 100;
}

// Units left at the deal price, or null when the deal has no cap.
export function dealLeft(deal: StoreDeal): number | null {
  return deal.maxQty == null ? null : Math.max(0, deal.maxQty - deal.soldQty);
}

// "02:14:09" under a day, "3d 04:10:05" beyond.
export function formatCountdown(ms: number): string {
  const total = Math.max(0, Math.floor(ms / 1000));
  const d = Math.floor(total / 86400);
  const h = Math.floor((total % 86400) / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d > 0 ? `${d}d ` : ""}${pad(h)}:${pad(m)}:${pad(s)}`;
}

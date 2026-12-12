import { dealPrice, type StoreDeal } from "./deals";

// The price of one cart line from the catalogue: a photo's own price wins over
// the unit price, then any live deal takes its percentage off.
export function priceLine(
  unit: { price: number },
  variant: { price: number | null } | null | undefined,
  deal: StoreDeal | null | undefined
): { listPrice: number; price: number; deal: StoreDeal | null } {
  const listPrice = variant?.price ?? unit.price;
  return deal
    ? { listPrice, price: dealPrice(listPrice, deal.percent), deal }
    : { listPrice, price: listPrice, deal: null };
}

// Tax (GST) rules shared by the storefront, cart, checkout, invoices and
// reports. Pure functions only: safe to import from client components.
//
//   OFF        No GST anywhere. Prices are charged exactly as entered.
//   INCLUSIVE  Prices already include GST (the default, how the shop always
//              worked). Totals don't change; invoices show the GST part.
//   EXCLUSIVE  Prices are before GST. GST is added on top of GST-applicable
//              lines, so the order total = subtotal + GST.
//
// Only units marked "GST applicable" in the product form are taxed.

export const TAX_MODES = ["OFF", "INCLUSIVE", "EXCLUSIVE"] as const;
export type TaxMode = (typeof TAX_MODES)[number];

export type TaxSettings = { mode: TaxMode; rate: number };

export const TAX_MODE_LABEL: Record<TaxMode, string> = {
  OFF: "No tax",
  INCLUSIVE: "Prices include GST",
  EXCLUSIVE: "GST added at checkout",
};

export function isTaxMode(v: unknown): v is TaxMode {
  return typeof v === "string" && (TAX_MODES as readonly string[]).includes(v);
}

export function toTaxMode(v: unknown): TaxMode {
  return isTaxMode(v) ? v : "INCLUSIVE";
}

const round2 = (n: number) => Math.round(n * 100) / 100;

/**
 * The price a customer is charged per unit, before any GST added on top.
 * Unit `price` is stored GST-inclusive and `priceExGst` before GST, so in
 * EXCLUSIVE mode the before-GST figure is used (derived if it wasn't entered).
 */
export function sellingPrice(
  unit: { price: number; priceExGst?: number | null; gstApplicable?: boolean | null },
  tax: TaxSettings,
): number {
  if (tax.mode !== "EXCLUSIVE" || !unit.gstApplicable) return unit.price;
  if (unit.priceExGst != null) return unit.priceExGst;
  return round2(unit.price / (1 + tax.rate / 100));
}

export type TaxBreakdown = {
  subtotal: number; // sum of line amounts, as charged per unit
  taxableAmount: number; // part of the subtotal that GST applies to
  tax: number; // GST amount (contained in, or added to, the subtotal)
  total: number; // what the customer pays
};

export function computeTax(lines: { amount: number; taxable: boolean }[], tax: TaxSettings): TaxBreakdown {
  const subtotal = round2(lines.reduce((s, l) => s + l.amount, 0));
  const taxableAmount = round2(lines.filter((l) => l.taxable).reduce((s, l) => s + l.amount, 0));
  const r = tax.rate;
  if (tax.mode === "OFF" || r <= 0 || taxableAmount <= 0) {
    return { subtotal, taxableAmount: tax.mode === "OFF" ? 0 : taxableAmount, tax: 0, total: subtotal };
  }
  if (tax.mode === "INCLUSIVE") {
    return { subtotal, taxableAmount, tax: round2((taxableAmount * r) / (100 + r)), total: subtotal };
  }
  const added = round2((taxableAmount * r) / 100);
  return { subtotal, taxableAmount, tax: added, total: round2(subtotal + added) };
}

/** What an order costs the customer: its lines, plus GST when it was added on top. */
export function orderTotal(order: {
  items: { amount: number }[];
  taxMode?: string | null;
  taxAmount?: number | null;
}): number {
  const lines = order.items.reduce((s, it) => s + it.amount, 0);
  return order.taxMode === "EXCLUSIVE" ? round2(lines + (order.taxAmount ?? 0)) : lines;
}

import { create } from "zustand";
import { persist } from "zustand/middleware";

export type CartLine = {
  productId: string;
  name: string;
  sku: string;
  unitLabel: string;
  packSize: string;
  price: number;
  quantity: number;
  // The product photo the customer picked, when photos act as variants
  // (each can have its own price / stock). Absent for plain products.
  variantId?: string;
  variantLabel?: string | null;
  imageUrl?: string;
  // Stock available for the chosen photo when it's tracked, as last seen on
  // the storefront. Checkout re-checks against the live number.
  maxQty?: number | null;
  // GST % included in price (0 = none). Undefined on lines saved before carts tracked GST.
  gstRate?: number;
  // Set while the price is a deal price: the normal price, and when the deal ends.
  wasPrice?: number;
  dealEndsAt?: string;
};

// The current price of a line, as /api/cart-prices returns it.
export type LinePriceInfo = { price: number; wasPrice: number | null; dealEndsAt: string | null };

// GST already included in the cart's prices, for the cart's totals breakdown.
export function cartGstSummary(lines: CartLine[]) {
  let total = 0;
  let gst = 0;
  for (const l of lines) {
    const amount = l.price * l.quantity;
    total += amount;
    if (l.gstRate && l.gstRate > 0) gst += amount - amount / (1 + l.gstRate / 100);
  }
  return { total, gst, subtotal: total - gst };
}

function clampQty(qty: number, max: number | null | undefined) {
  return max != null ? Math.min(qty, max) : qty;
}

// Identifies a cart line: same product + unit + chosen photo.
export type CartLineKey = Pick<CartLine, "productId" | "unitLabel" | "variantId">;

export function isSameLine(a: CartLineKey, b: CartLineKey) {
  return a.productId === b.productId && a.unitLabel === b.unitLabel && (a.variantId ?? null) === (b.variantId ?? null);
}

export function cartLineKey(l: CartLineKey) {
  return `${l.productId}|${l.unitLabel}|${l.variantId ?? ""}`;
}

type CartState = {
  lines: CartLine[];
  activeAccountId: string | null;
  drawerOpen: boolean;
  addLine: (line: Omit<CartLine, "quantity">, qty?: number) => void;
  removeLine: (key: CartLineKey) => void;
  setQuantity: (key: CartLineKey, qty: number) => void;
  clear: () => void;
  // Fills in photos (by productId) and GST rates (by "productId|unitLabel") that older lines lack.
  fillLineInfo: (info: { images: Record<string, string>; gst: Record<string, number> }) => void;
  // Applies current prices (keyed by cartLineKey), e.g. when a deal starts or ends.
  applyPrices: (prices: Record<string, LinePriceInfo>) => void;
  setActiveAccount: (id: string | null) => void;
  openDrawer: () => void;
  closeDrawer: () => void;
  totalItems: () => number;
  totalAmount: () => number;
};

export const useCartStore = create<CartState>()(
  persist(
    (set, get) => ({
      lines: [],
      activeAccountId: null,
      drawerOpen: false,
      addLine: (line, qty = 1) =>
        set((state) => {
          const existing = state.lines.find((l) => isSameLine(l, line));
          if (existing) {
            return {
              lines: state.lines.map((l) =>
                l === existing
                  ? {
                      ...l,
                      imageUrl: l.imageUrl ?? line.imageUrl,
                      gstRate: line.gstRate ?? l.gstRate,
                      maxQty: line.maxQty,
                      quantity: clampQty(l.quantity + qty, line.maxQty),
                      // Adding again takes the price shown now (a deal may have started or ended).
                      price: line.price,
                      wasPrice: line.wasPrice,
                      dealEndsAt: line.dealEndsAt,
                    }
                  : l
              ),
            };
          }
          const quantity = clampQty(qty, line.maxQty);
          if (quantity <= 0) return state;
          return { lines: [...state.lines, { ...line, quantity }] };
        }),
      removeLine: (key) =>
        set((state) => ({
          lines: state.lines.filter((l) => !isSameLine(l, key)),
        })),
      setQuantity: (key, qty) =>
        set((state) => ({
          lines: state.lines
            .map((l) => (isSameLine(l, key) ? { ...l, quantity: clampQty(qty, l.maxQty) } : l))
            .filter((l) => l.quantity > 0),
        })),
      clear: () => set({ lines: [] }),
      fillLineInfo: ({ images, gst }) =>
        set((state) => ({
          lines: state.lines.map((l) => {
            const next = { ...l };
            if (!next.imageUrl && images[l.productId]) next.imageUrl = images[l.productId];
            const rate = gst[`${l.productId}|${l.unitLabel}`];
            if (next.gstRate === undefined && rate !== undefined) next.gstRate = rate;
            return next;
          }),
        })),
      applyPrices: (prices) =>
        set((state) => {
          let changed = false;
          const lines = state.lines.map((l) => {
            const p = prices[cartLineKey(l)];
            if (!p) return l;
            const wasPrice = p.wasPrice ?? undefined;
            const dealEndsAt = p.dealEndsAt ?? undefined;
            if (l.price === p.price && l.wasPrice === wasPrice && l.dealEndsAt === dealEndsAt) return l;
            changed = true;
            return { ...l, price: p.price, wasPrice, dealEndsAt };
          });
          return changed ? { lines } : state;
        }),
      setActiveAccount: (id) => set({ activeAccountId: id }),
      openDrawer: () => set({ drawerOpen: true }),
      closeDrawer: () => set({ drawerOpen: false }),
      totalItems: () => get().lines.reduce((sum, l) => sum + l.quantity, 0),
      totalAmount: () => get().lines.reduce((sum, l) => sum + l.quantity * l.price, 0),
    }),
    {
      name: "bulk-supply-cart",
      skipHydration: true,
      partialize: (state) => ({ lines: state.lines, activeAccountId: state.activeAccountId }),
    }
  )
);

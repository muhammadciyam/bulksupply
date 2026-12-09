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
};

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
  // Sets photos (productId -> url) on lines that have none.
  fillImages: (byProduct: Record<string, string>) => void;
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
                  ? { ...l, imageUrl: l.imageUrl ?? line.imageUrl, maxQty: line.maxQty, quantity: clampQty(l.quantity + qty, line.maxQty) }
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
      fillImages: (byProduct) =>
        set((state) => ({
          lines: state.lines.map((l) => (!l.imageUrl && byProduct[l.productId] ? { ...l, imageUrl: byProduct[l.productId] } : l)),
        })),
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

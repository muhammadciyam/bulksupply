import { cartGstSummary, type CartLine } from "@/lib/cart-store";
import { formatMVR } from "@/lib/format";

// Small note under a cart line saying whether its price includes GST.
export function CartLineGst({ rate }: { rate?: number }) {
  if (rate === undefined) return null;
  return rate > 0 ? (
    <span className="inline-block rounded bg-brand-green/10 px-1.5 py-px text-[10px] font-medium text-brand-green">
      incl. {rate}% GST
    </span>
  ) : (
    <span className="inline-block rounded bg-gray-100 px-1.5 py-px text-[10px] text-gray-500">No GST</span>
  );
}

// Subtotal / GST lines shown above the cart total when any item carries GST.
export function CartGstBreakdown({ lines }: { lines: CartLine[] }) {
  const { gst, subtotal } = cartGstSummary(lines);
  if (gst <= 0) return null;
  return (
    <div className="space-y-1 text-xs text-gray-500">
      <div className="flex justify-between">
        <span>Subtotal (excl. GST)</span>
        <span>MVR {formatMVR(subtotal)}</span>
      </div>
      <div className="flex justify-between">
        <span>GST</span>
        <span>MVR {formatMVR(gst)}</span>
      </div>
    </div>
  );
}

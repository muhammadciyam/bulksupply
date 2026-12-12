import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getLiveDealsFor } from "@/lib/deals-server";
import { priceLine } from "@/lib/line-pricing";
import type { LinePriceInfo } from "@/lib/cart-store";

type LineRef = { productId: string; unitLabel: string; variantId?: string };

// Current prices for the lines in a cart, so the cart shows what checkout will
// charge once a deal starts or ends.
// POST { lines: [{ productId, unitLabel, variantId? }] } -> { prices: { [cartLineKey]: LinePriceInfo } }
export async function POST(req: Request) {
  const body = (await req.json().catch(() => null)) as { lines?: LineRef[] } | null;
  const lines = (Array.isArray(body?.lines) ? body.lines : [])
    .filter((l) => typeof l?.productId === "string" && typeof l?.unitLabel === "string")
    .slice(0, 200);
  if (lines.length === 0) return NextResponse.json({ prices: {} });

  const productIds = [...new Set(lines.map((l) => l.productId))];
  const [products, deals] = await Promise.all([
    prisma.product.findMany({
      where: { id: { in: productIds } },
      select: {
        id: true,
        units: { select: { label: true, price: true } },
        images: { select: { id: true, price: true } },
      },
    }),
    getLiveDealsFor(productIds),
  ]);

  const prices: Record<string, LinePriceInfo> = {};
  for (const l of lines) {
    const product = products.find((p) => p.id === l.productId);
    const unit = product?.units.find((u) => u.label === l.unitLabel);
    if (!product || !unit) continue; // gone: checkout explains it
    const variant = l.variantId ? product.images.find((i) => i.id === l.variantId) : null;
    const priced = priceLine(unit, variant, deals[product.id]);
    // Same key as cartLineKey() in the cart store.
    prices[`${l.productId}|${l.unitLabel}|${l.variantId ?? ""}`] = {
      price: priced.price,
      wasPrice: priced.deal ? priced.listPrice : null,
      dealEndsAt: priced.deal?.endsAt ?? null,
    };
  }
  return NextResponse.json({ prices }, { headers: { "Cache-Control": "no-store" } });
}

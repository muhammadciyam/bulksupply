import { NextResponse } from "next/server";
import { revalidateTag } from "next/cache";
import { auth } from "@/auth";
import { prisma } from "@/lib/prisma";
import { isVariantOutOfStock } from "@/lib/variant-stock";

class OutOfStockError extends Error {}

function variantName(productName: string, label: string | null) {
  return `${productName}${label ? ` (${label})` : ""}`;
}

export async function POST(req: Request) {
  const session = await auth();
  if (!session?.user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const body = await req.json();
  const lines = body.lines as {
    productId: string;
    unitLabel: string;
    quantity: number;
    variantId?: string;
  }[];
  const businessAccountId = body.businessAccountId as string | null | undefined;
  const customerReference = body.customerReference as string | undefined;

  if (!lines || lines.length === 0) {
    return NextResponse.json({ error: "Cart is empty" }, { status: 400 });
  }

  // Prices and per-photo stock come from the database, never the client: a
  // photo can carry its own price and be marked out of stock at any time.
  const productIds = [...new Set(lines.map((l) => l.productId))];
  const products = await prisma.product.findMany({
    where: { id: { in: productIds } },
    include: { units: true, images: true },
  });
  const items: {
    productId: string;
    unitLabel: string;
    quantity: number;
    unitPrice: number;
    amount: number;
    variantLabel: string | null;
    variantImageUrl: string | null;
    variantId: string | null;
  }[] = [];
  for (const l of lines) {
    const product = products.find((p) => p.id === l.productId);
    const unit = product?.units.find((u) => u.label === l.unitLabel);
    const quantity = Math.floor(Number(l.quantity));
    if (!product || !unit || !(quantity > 0)) {
      return NextResponse.json(
        { error: "An item in your cart is no longer available. Please remove it and try again." },
        { status: 400 }
      );
    }
    const variant = l.variantId ? product.images.find((img) => img.id === l.variantId) : undefined;
    if (l.variantId && !variant) {
      return NextResponse.json(
        { error: `The option you picked for ${product.name} is no longer available. Please remove it and add it again.` },
        { status: 400 }
      );
    }
    if (variant && isVariantOutOfStock(variant)) {
      return NextResponse.json(
        { error: `${variantName(product.name, variant.label)} is out of stock. Please remove it from your cart.` },
        { status: 400 }
      );
    }
    const unitPrice = variant?.price ?? unit.price;
    items.push({
      productId: product.id,
      unitLabel: unit.label,
      quantity,
      unitPrice,
      amount: unitPrice * quantity,
      variantLabel: variant?.label ?? null,
      variantImageUrl: variant?.imageUrl ?? null,
      variantId: variant?.id ?? null,
    });
  }

  // Photos with tracked stock: the same photo may appear on several lines
  // (different units), so check the combined quantity.
  const demand = new Map<string, { qty: number; name: string; available: number }>();
  for (const it of items) {
    if (!it.variantId) continue;
    const product = products.find((p) => p.id === it.productId)!;
    const img = product.images.find((i) => i.id === it.variantId)!;
    if (img.stockQty == null) continue;
    const d = demand.get(img.id) ?? { qty: 0, name: variantName(product.name, img.label), available: img.stockQty };
    d.qty += it.quantity;
    demand.set(img.id, d);
  }
  for (const d of demand.values()) {
    if (d.qty > d.available) {
      return NextResponse.json(
        { error: `Only ${d.available} of ${d.name} available. Please lower the quantity in your cart.` },
        { status: 400 }
      );
    }
  }

  const orderNumber = String(200000 + Math.floor(Math.random() * 90000));

  let order;
  try {
    order = await prisma.$transaction(async (tx) => {
      // Conditional decrement: fails if someone else bought the stock first.
      for (const [id, d] of demand) {
        const res = await tx.productImage.updateMany({
          where: { id, stockQty: { gte: d.qty } },
          data: { stockQty: { decrement: d.qty } },
        });
        if (res.count === 0) throw new OutOfStockError(`${d.name} just sold out or has less stock left. Please check your cart.`);
      }
      return tx.order.create({
        data: {
          orderNumber,
          userId: session.user.id,
          businessAccountId: businessAccountId || null,
          customerReference: customerReference || null,
          items: { create: items },
          history: { create: [{ status: "RECEIVED" }] },
        },
      });
    });
  } catch (err) {
    if (err instanceof OutOfStockError) return NextResponse.json({ error: err.message }, { status: 409 });
    throw err;
  }

  // Stock counts are shown on the storefront, so drop the cached product list now.
  if (demand.size > 0) revalidateTag("products", { expire: 0 });

  return NextResponse.json({ orderNumber: order.orderNumber });
}

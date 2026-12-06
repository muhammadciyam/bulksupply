import { NextResponse } from "next/server";
import { auth } from "@/auth";
import { prisma } from "@/lib/prisma";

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
  const items = [];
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
    if (variant?.outOfStock) {
      return NextResponse.json(
        { error: `${product.name}${variant.label ? ` (${variant.label})` : ""} is out of stock. Please remove it from your cart.` },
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
    });
  }

  const orderNumber = String(200000 + Math.floor(Math.random() * 90000));

  const order = await prisma.order.create({
    data: {
      orderNumber,
      userId: session.user.id,
      businessAccountId: businessAccountId || null,
      customerReference: customerReference || null,
      items: { create: items },
      history: { create: [{ status: "RECEIVED" }] },
    },
  });

  return NextResponse.json({ orderNumber: order.orderNumber });
}

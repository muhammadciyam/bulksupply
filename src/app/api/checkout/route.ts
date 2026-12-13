import { NextResponse, after } from "next/server";
import { revalidateTag } from "next/cache";
import bcrypt from "bcryptjs";
import { auth } from "@/auth";
import { prisma } from "@/lib/prisma";
import { isVariantOutOfStock } from "@/lib/variant-stock";
import {
  isValidEmail,
  isValidPhone,
  newTrackingToken,
  normalizePhone,
  splitName,
  trackingPath,
} from "@/lib/checkout-contact";
import { siteUrl } from "@/lib/email";
import { sendOrderPlacedEmail } from "@/lib/order-emails";
import { getLiveDealsFor } from "@/lib/deals-server";
import { dealLeft } from "@/lib/deals";
import { priceLine } from "@/lib/line-pricing";
import { orderTotal } from "@/lib/tax";

class OutOfStockError extends Error {}

function variantName(productName: string, label: string | null) {
  return `${productName}${label ? ` (${label})` : ""}`;
}

function bad(error: string, status = 400, extra?: Record<string, unknown>) {
  return NextResponse.json({ error, ...extra }, { status });
}

// The customer the order belongs to. Logged-in customers order as themselves.
// Guests are matched to (or create) a guest user by phone/email; if those
// belong to a real account they must log in, so nobody can add orders to
// someone else's account.
async function resolveCustomer(
  sessionUserId: string | undefined,
  contact: { name: string; phone: string; email: string }
): Promise<{ userId: string } | { error: NextResponse }> {
  if (sessionUserId) return { userId: sessionUserId };

  const matches = await prisma.user.findMany({
    where: { OR: [{ phone: contact.phone }, { email: contact.email }] },
  });
  if (matches.some((u) => !u.isGuest)) {
    return {
      error: bad(
        "An account already uses this phone number or email. Please log in to place your order.",
        409,
        { needsLogin: true }
      ),
    };
  }
  const existing = matches.find((u) => u.phone === contact.phone) ?? matches[0];
  if (existing) return { userId: existing.id };

  const { firstName, lastName } = splitName(contact.name);
  const guest = await prisma.user.create({
    data: {
      firstName,
      lastName,
      phone: contact.phone,
      email: contact.email,
      // Never usable: guests can't log in (see auth.ts) until they register.
      passwordHash: await bcrypt.hash(newTrackingToken(), 10),
      isGuest: true,
    },
  });
  return { userId: guest.id };
}

export async function POST(req: Request) {
  const session = await auth();
  const isCustomer = session?.user && session.user.role === "CUSTOMER";
  if (session?.user && !isCustomer) {
    return bad("Staff accounts can't place orders. Please log out first.", 403);
  }

  const body = await req.json();
  const lines = body.lines as {
    productId: string;
    unitLabel: string;
    quantity: number;
    variantId?: string;
  }[];
  const businessAccountId = isCustomer ? (body.businessAccountId as string | null | undefined) : null;
  const customerReference = String(body.customerReference ?? "").trim().slice(0, 500);
  const payNow = body.payNow === true;
  const emailUpdates = body.emailUpdates === true;

  const contact = {
    name: String(body.contact?.name ?? "").trim().slice(0, 100),
    phone: normalizePhone(String(body.contact?.phone ?? "")),
    email: String(body.contact?.email ?? "").trim().toLowerCase(),
  };
  const deliveryMethod = body.delivery?.method === "pickup" ? "pickup" : "delivery";
  const location = String(body.delivery?.location ?? "").trim().slice(0, 100);
  const addressDetails = String(body.delivery?.addressDetails ?? "").trim().slice(0, 300);

  if (!Array.isArray(lines) || lines.length === 0) return bad("Cart is empty");
  if (!contact.name) return bad("Please enter your name");
  if (!isValidPhone(contact.phone)) return bad("Please enter a valid phone number");
  if (!isValidEmail(contact.email)) return bad("Please enter a valid email address");
  if (deliveryMethod === "delivery" && !location) return bad("Please enter the delivery island / area");

  if (businessAccountId) {
    const account = await prisma.businessAccount.findFirst({
      where: { id: businessAccountId, ownerId: session!.user.id },
    });
    if (!account) return bad("That business account was not found");
  }

  // Prices and per-photo stock come from the database, never the client: a
  // photo can carry its own price and be marked out of stock at any time.
  const productIds = [...new Set(lines.map((l) => l.productId))];
  const [products, deals] = await Promise.all([
    prisma.product.findMany({
      where: { id: { in: productIds } },
      include: { units: true, images: true },
    }),
    // Live flash / limited-time deals take their % off the catalogue price.
    getLiveDealsFor(productIds),
  ]);
  // Units bought at each deal's price, to respect a deal's quantity cap.
  const dealDemand = new Map<string, { qty: number; name: string; left: number | null }>();
  const items: {
    productId: string;
    unitLabel: string;
    quantity: number;
    unitPrice: number;
    amount: number;
    variantLabel: string | null;
    variantImageUrl: string | null;
    variantId: string | null;
    gstRate: number;
  }[] = [];
  // Rate for GST units saved before the rate was stored on each unit.
  const shopGst = (await prisma.appSettings.findUnique({ where: { id: "singleton" }, select: { gstPercent: true } }))
    ?.gstPercent ?? 0;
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
    const { price: unitPrice, deal } = priceLine(unit, variant, deals[product.id]);
    if (deal) {
      const d = dealDemand.get(deal.id) ?? { qty: 0, name: product.name, left: dealLeft(deal) };
      d.qty += quantity;
      dealDemand.set(deal.id, d);
    }
    items.push({
      productId: product.id,
      unitLabel: unit.label,
      quantity,
      unitPrice,
      amount: unitPrice * quantity,
      variantLabel: variant?.label ?? null,
      variantImageUrl: variant?.imageUrl ?? null,
      variantId: variant?.id ?? null,
      // Prices are GST-inclusive; record which rate this line carries (0 = no GST).
      gstRate: unit.gstApplicable ? (unit.gstRate ?? shopGst) : 0,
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

  for (const d of dealDemand.values()) {
    if (d.left != null && d.qty > d.left) {
      return NextResponse.json(
        { error: `Only ${d.left} of ${d.name} left at the deal price. Please lower the quantity in your cart.` },
        { status: 400 }
      );
    }
  }

  const customer = await resolveCustomer(isCustomer ? session!.user.id : undefined, contact);
  if ("error" in customer) return customer.error;

  const settings = payNow
    ? await prisma.appSettings.findUnique({ where: { id: "singleton" }, select: { paymentDeadlineDays: true } })
    : null;
  const paymentDeadline = payNow
    ? new Date(Date.now() + (settings?.paymentDeadlineDays ?? 3) * 24 * 60 * 60 * 1000)
    : null;

  const orderNumber = String(200000 + Math.floor(Math.random() * 90000));
  const trackingToken = newTrackingToken();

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
      // Claim deal units; fails if others took the last ones at the deal price first.
      for (const [id, d] of dealDemand) {
        const claimed = await tx.$executeRaw`
          UPDATE "Deal" SET "soldQty" = "soldQty" + ${d.qty}
          WHERE "id" = ${id} AND ("maxQty" IS NULL OR "soldQty" + ${d.qty} <= "maxQty")`;
        if (claimed === 0) {
          throw new OutOfStockError(`The deal on ${d.name} just sold out. Please refresh your cart to see the current price.`);
        }
      }
      // Paying at checkout skips the confirm/quote steps: prices come from the
      // catalogue, so the order goes straight to awaiting slip verification.
      return tx.order.create({
        data: {
          orderNumber,
          userId: customer.userId,
          businessAccountId: businessAccountId || null,
          customerReference: customerReference || null,
          contactName: contact.name,
          contactPhone: contact.phone,
          contactEmail: contact.email,
          trackingToken,
          emailUpdates,
          deliveryMethod,
          status: payNow ? "PAYMENT_PROCESSING" : "RECEIVED",
          paymentDeadline,
          delivery:
            deliveryMethod === "delivery"
              ? { create: { location, addressDetails: addressDetails || null } }
              : undefined,
          items: { create: items },
          history: {
            create: payNow
              ? [
                  { status: "RECEIVED" },
                  { status: "PAYMENT_PROCESSING", changedBy: "Customer (paying by bank transfer at checkout)" },
                ]
              : [{ status: "RECEIVED" }],
          },
        },
      });
    });
  } catch (err) {
    if (err instanceof OutOfStockError) return NextResponse.json({ error: err.message }, { status: 409 });
    throw err;
  }

  // Stock counts are shown on the storefront, so drop the cached product list now.
  if (demand.size > 0) revalidateTag("products", { expire: 0 });
  // Deal "sold" counts are shown too.
  if (dealDemand.size > 0) revalidateTag("deals", { expire: 0 });

  await prisma.notification.create({
    data: {
      type: "NEW_ORDER",
      message: `New ${isCustomer ? "" : "guest "}order #${order.orderNumber} from ${contact.name}`,
      orderId: order.id,
    },
  });

  if (emailUpdates) {
    const baseUrl = await siteUrl();
    const orderId = order.id;
    after(() => sendOrderPlacedEmail(orderId, baseUrl));
  }

  return NextResponse.json({
    orderId: order.id,
    orderNumber: order.orderNumber,
    trackingToken,
    trackingUrl: trackingPath(order.orderNumber, trackingToken),
    isGuest: !isCustomer,
    // What the customer owes, for paying online straight away.
    total: orderTotal({ items, taxMode: order.taxMode, taxAmount: order.taxAmount }),
  });
}

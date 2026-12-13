import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { createPaypalOrder, paypalConfigured, PaypalError, usdDueFor } from "@/lib/paypal";
import { notPayableReason, payableOrder } from "./access";

// Starts a PayPal payment for an order: POST { token? } -> { paypalOrderId, usd, mvr }
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  if (!paypalConfigured()) return NextResponse.json({ error: "Online payment is not available right now." }, { status: 503 });
  const { id } = await params;
  const body = await req.json().catch(() => ({}));
  const order = await payableOrder(id, body?.token);
  if (!order) return NextResponse.json({ error: "Not found" }, { status: 404 });
  const reason = notPayableReason(order);
  if (reason) return NextResponse.json({ error: reason }, { status: 400 });

  const { mvr, usd } = await usdDueFor(order);
  if (!(usd >= 0.01)) return NextResponse.json({ error: "This order has nothing to pay." }, { status: 400 });

  const settings = await prisma.appSettings.findUnique({ where: { id: "singleton" }, select: { businessName: true } });
  try {
    const paypalOrderId = await createPaypalOrder({
      orderId: order.id,
      orderNumber: order.orderNumber,
      usd,
      brandName: settings?.businessName || "Bulk Supply",
    });
    return NextResponse.json({ paypalOrderId, usd, mvr });
  } catch (e) {
    console.error("PayPal create order failed", e);
    const message = e instanceof PaypalError ? e.message : "Could not start the PayPal payment.";
    return NextResponse.json({ error: message }, { status: 502 });
  }
}

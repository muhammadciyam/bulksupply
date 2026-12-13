import { NextResponse } from "next/server";
import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/prisma";
import { PAYMENT_SLIP_BUCKET, removeFromBucket } from "@/lib/supabase-storage";
import { capturePaypalOrder, PAYPAL_CURRENCY, paypalConfigured, PaypalError, usdDueFor } from "@/lib/paypal";
import { notPayableReason, payableOrder } from "../access";

// PayPal errors where the buyer should simply pick another card / funding source.
const RETRYABLE = new Set(["INSTRUMENT_DECLINED", "PAYER_ACTION_REQUIRED"]);

// Finishes a PayPal payment the buyer approved:
// POST { token?, paypalOrderId } -> { status: "paid" | "review" } or { error, retry? }
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  if (!paypalConfigured()) return NextResponse.json({ error: "Online payment is not available right now." }, { status: 503 });
  const { id } = await params;
  const body = await req.json().catch(() => ({}));
  const paypalOrderId = typeof body?.paypalOrderId === "string" ? body.paypalOrderId : "";
  if (!paypalOrderId) return NextResponse.json({ error: "Missing PayPal payment." }, { status: 400 });

  const order = await payableOrder(id, body?.token);
  if (!order) return NextResponse.json({ error: "Not found" }, { status: 404 });
  // A repeated request for a payment already recorded is fine.
  const existing = order.paymentSlip;
  if (existing && existing.method === "PAYPAL" && existing.paypalOrderId === paypalOrderId) {
    return NextResponse.json({ status: existing.status === "VERIFIED" ? "paid" : "review" });
  }
  const reason = notPayableReason(order);
  if (reason) return NextResponse.json({ error: reason }, { status: 400 });

  let result: Awaited<ReturnType<typeof capturePaypalOrder>>;
  try {
    result = await capturePaypalOrder(paypalOrderId);
  } catch (e) {
    console.error("PayPal capture failed", e);
    if (e instanceof PaypalError && e.issue && RETRYABLE.has(e.issue)) {
      return NextResponse.json({ error: "Your card or PayPal balance was declined. Please try another way to pay.", retry: true }, { status: 402 });
    }
    return NextResponse.json({ error: e instanceof PaypalError ? e.message : "Could not complete the PayPal payment." }, { status: 502 });
  }

  const { capture, customId } = result;
  // The PayPal order must have been created for this shop order.
  if (customId && customId !== order.id) {
    console.error("PayPal order belongs to another order", { paypalOrderId, customId, orderId: order.id });
    return NextResponse.json({ error: "That PayPal payment belongs to a different order." }, { status: 400 });
  }
  if (capture.status === "DECLINED" || capture.status === "FAILED") {
    return NextResponse.json({ error: "The payment was declined. Please try another way to pay.", retry: true }, { status: 402 });
  }

  const paid = Number(capture.amount.value);
  const { usd: due } = await usdDueFor(order);
  const amountOk = capture.amount.currency_code === PAYPAL_CURRENCY && Math.abs(paid - due) < 0.005;
  const verified = capture.status === "COMPLETED" && amountOk;
  const label = `PayPal ${capture.amount.currency_code} ${paid.toFixed(2)}`;
  const note = verified
    ? null
    : capture.status !== "COMPLETED"
      ? "PayPal is still processing this payment."
      : `Paid ${capture.amount.currency_code} ${paid.toFixed(2)} but USD ${due.toFixed(2)} was due. Check before verifying.`;

  const now = new Date();
  const fields = {
    method: "PAYPAL",
    paypalOrderId,
    paypalCaptureId: capture.id,
    paidAmount: paid,
    paidCurrency: capture.amount.currency_code,
    refundedAt: null,
    filePath: "",
    fileName: label,
    mimeType: "application/x-paypal",
    uploadedAt: now,
    status: verified ? ("VERIFIED" as const) : ("PENDING" as const),
    verifiedAt: verified ? now : null,
    verifiedBy: verified ? "PayPal (automatic)" : null,
    rejectionReason: note,
  };
  const oldFile = order.paymentSlip?.method === "BANK_SLIP" ? order.paymentSlip.filePath : null;
  await prisma.paymentSlip.upsert({
    where: { orderId: order.id },
    create: { orderId: order.id, ...fields },
    update: fields,
  });
  // An earlier bank slip is replaced by the online payment.
  if (oldFile) await removeFromBucket(PAYMENT_SLIP_BUCKET, oldFile).catch(() => {});

  await prisma.notification.create({
    data: {
      type: "PAYPAL_PAYMENT",
      message: verified
        ? `Order #${order.orderNumber} paid with PayPal (${label})`
        : `PayPal payment for order #${order.orderNumber} needs checking: ${note}`,
      orderId: order.id,
    },
  });

  revalidatePath("/account/orders");
  revalidatePath(`/track/${order.orderNumber}`);
  revalidatePath(`/admin/orders/${order.id}`);
  revalidatePath("/admin/payments");
  return NextResponse.json({ status: verified ? "paid" : "review" });
}

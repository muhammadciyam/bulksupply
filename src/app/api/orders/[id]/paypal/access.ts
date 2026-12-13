import { auth } from "@/auth";
import { prisma } from "@/lib/prisma";
import { tokenMatches } from "@/lib/checkout-contact";

// An order a shopper may pay for online: they own it (logged in) or hold its
// tracking link. Returns null when not found or not theirs (shown as 404).
export async function payableOrder(id: string, token: unknown) {
  const [session, order] = await Promise.all([
    auth(),
    prisma.order.findUnique({ where: { id }, include: { items: true, paymentSlip: true } }),
  ]);
  if (!order) return null;
  const isOwner = !!session?.user && order.userId === session.user.id;
  const hasLink = tokenMatches(order.trackingToken, typeof token === "string" ? token : "");
  return isOwner || hasLink ? order : null;
}

// Why an order can't take an online payment right now, or null when it can.
export function notPayableReason(order: { status: string; paymentSlip: { status: string; method: string } | null }) {
  if (order.status !== "PAYMENT_PROCESSING") return "This order is not waiting for payment.";
  if (order.paymentSlip?.status === "VERIFIED") return "This order is already paid.";
  if (order.paymentSlip?.method === "PAYPAL" && order.paymentSlip.status === "PENDING") {
    return "A PayPal payment for this order is already being checked.";
  }
  return null;
}

import { prisma } from "@/lib/prisma";
import { escapeHtml, sendEmail } from "@/lib/email";
import { newTrackingToken, trackingPath } from "@/lib/checkout-contact";
import { ORDER_STATUS_LABEL, formatMVR } from "@/lib/format";
import type { OrderStatus } from "@prisma/client";

// Customer-facing order emails. Each takes the site's base URL, worked out by
// the caller during the request (see siteUrl), because these usually run
// inside after(), where request headers can't be read.

const STATUS_MESSAGE: Partial<Record<OrderStatus, string>> = {
  ORDER_CONFIRMED: "Your order has been confirmed.",
  PRICE_QUOTED: "We've priced your order. Please check the amount on your tracking page.",
  PAYMENT_PROCESSING: "Your order is ready for payment. Please transfer the amount and upload your payment slip.",
  ORDER_INVOICED: "Your payment has been verified and your order has been invoiced.",
  ON_DELIVERY: "Your order is on its way.",
  COMPLETE: "Your order is complete. Thank you for shopping with us!",
  CANCELLED: "Your order has been cancelled. Please contact us if you have any questions.",
};

async function loadOrder(orderId: string) {
  const order = await prisma.order.findUnique({
    where: { id: orderId },
    select: {
      id: true,
      orderNumber: true,
      status: true,
      contactName: true,
      contactEmail: true,
      emailUpdates: true,
      trackingToken: true,
      items: { select: { amount: true } },
    },
  });
  if (!order?.contactEmail) return null;
  // Older orders may predate tracking links: give them one now.
  const token =
    order.trackingToken ??
    (await prisma.order.update({ where: { id: orderId }, data: { trackingToken: newTrackingToken() } })).trackingToken!;
  return { ...order, token, total: order.items.reduce((s, it) => s + it.amount, 0) };
}

async function businessName() {
  const s = await prisma.appSettings.findUnique({ where: { id: "singleton" }, select: { businessName: true } });
  return s?.businessName ?? "Bulk Supply";
}

function layout(shop: string, heading: string, lines: string[], link: string, linkLabel: string) {
  const html = `<div style="font-family:Arial,sans-serif;max-width:520px;margin:0 auto;color:#1f2937">
  <h2 style="color:#0f2a4a;margin:0 0 12px">${escapeHtml(heading)}</h2>
  ${lines.map((l) => `<p style="margin:0 0 10px;font-size:14px;line-height:1.5">${escapeHtml(l)}</p>`).join("\n  ")}
  <p style="margin:20px 0"><a href="${escapeHtml(link)}" style="background:#16a34a;color:#fff;text-decoration:none;padding:10px 18px;border-radius:6px;font-weight:bold;font-size:14px">${escapeHtml(linkLabel)}</a></p>
  <p style="font-size:12px;color:#9ca3af">Keep this link private. Anyone with it can see your order and upload a payment slip.</p>
  <p style="font-size:12px;color:#9ca3af">${escapeHtml(shop)}</p>
</div>`;
  const text = `${heading}\n\n${lines.join("\n\n")}\n\n${linkLabel}: ${link}\n\nKeep this link private.\n${shop}`;
  return { html, text };
}

// Sent when the order is placed, if the customer asked for email updates.
export async function sendOrderPlacedEmail(orderId: string, baseUrl: string) {
  const order = await loadOrder(orderId);
  if (!order || !order.emailUpdates) return;
  const shop = await businessName();
  const link = `${baseUrl}${trackingPath(order.orderNumber, order.token)}`;
  const { html, text } = layout(
    shop,
    `Order #${order.orderNumber} received`,
    [
      `Hi ${order.contactName ?? "there"},`,
      `Thank you for your order. Total: MVR ${formatMVR(order.total)}.`,
      "We'll email you whenever its status changes. You can follow it and upload your payment slip any time with the link below.",
    ],
    link,
    "Track your order"
  );
  await sendEmail({ to: order.contactEmail!, subject: `${shop}: order #${order.orderNumber} received`, html, text });
}

// Sent when staff (or the auto-cancel) moves the order to a new status.
export async function sendOrderStatusEmail(orderId: string, baseUrl: string) {
  const order = await loadOrder(orderId);
  if (!order || !order.emailUpdates) return;
  const shop = await businessName();
  const label = ORDER_STATUS_LABEL[order.status] ?? order.status;
  const link = `${baseUrl}${trackingPath(order.orderNumber, order.token)}`;
  const { html, text } = layout(
    shop,
    `Order #${order.orderNumber}: ${label}`,
    [`Hi ${order.contactName ?? "there"},`, STATUS_MESSAGE[order.status] ?? `Your order status is now: ${label}.`],
    link,
    "View your order"
  );
  await sendEmail({ to: order.contactEmail!, subject: `${shop}: order #${order.orderNumber} is ${label.toLowerCase()}`, html, text });
}

// Sent on request from the Track order page. Always goes to the email on the
// order, so it never reveals the link to anyone else.
export async function sendTrackingLinkEmail(orderId: string, baseUrl: string) {
  const order = await loadOrder(orderId);
  if (!order) return;
  const shop = await businessName();
  const link = `${baseUrl}${trackingPath(order.orderNumber, order.token)}`;
  const { html, text } = layout(
    shop,
    `Your tracking link for order #${order.orderNumber}`,
    [`Hi ${order.contactName ?? "there"},`, "Here is the link to follow your order and upload your payment slip."],
    link,
    "Track your order"
  );
  await sendEmail({ to: order.contactEmail!, subject: `${shop}: tracking link for order #${order.orderNumber}`, html, text });
}

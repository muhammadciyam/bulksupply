"use server";

import { redirect } from "next/navigation";
import { after } from "next/server";
import { prisma } from "@/lib/prisma";
import { newTrackingToken, normalizePhone, trackingPath } from "@/lib/checkout-contact";
import { siteUrl } from "@/lib/email";
import { sendTrackingLinkEmail } from "@/lib/order-emails";

export type LookupState = { error?: string; sent?: string } | null;

const NOT_FOUND = "We couldn't find an order with those details. Please check the order number and the email or phone you used at checkout.";

// Accepts a plain order number ("#204512" too) or a full tracking link pasted in.
function parseOrderInput(raw: string): { orderNumber: string; token?: string } {
  const s = raw.trim();
  const link = s.match(/track\/(\d+)\?(?:.*&)?t=([A-Za-z0-9_-]+)/);
  if (link) return { orderNumber: link[1], token: link[2] };
  return { orderNumber: s.replace(/^#/, "").replace(/\s+/g, "") };
}

// Finds the order only when the email or phone matches the one given at
// checkout, so a guessed order number alone reveals nothing.
async function findOrder(orderInput: string, contactInput: string) {
  const { orderNumber, token } = parseOrderInput(orderInput);
  if (!/^\d{4,10}$/.test(orderNumber)) return null;
  if (token) return { orderNumber, token, id: null as string | null };

  const contact = contactInput.trim();
  if (!contact) return null;
  const order = await prisma.order.findUnique({
    where: { orderNumber },
    select: { id: true, trackingToken: true, contactEmail: true, contactPhone: true, user: { select: { email: true, phone: true } } },
  });
  if (!order) return null;

  const email = contact.toLowerCase();
  const phone = normalizePhone(contact);
  const emails = [order.contactEmail, order.user.email].filter(Boolean).map((e) => e!.toLowerCase());
  const phones = [order.contactPhone, order.user.phone].filter(Boolean).map((p) => normalizePhone(p!));
  if (!emails.includes(email) && !phones.includes(phone)) return null;

  const t =
    order.trackingToken ??
    (await prisma.order.update({ where: { id: order.id }, data: { trackingToken: newTrackingToken() } })).trackingToken!;
  return { orderNumber, token: t, id: order.id };
}

export async function lookupOrder(_prev: LookupState, formData: FormData): Promise<LookupState> {
  const orderInput = String(formData.get("order") ?? "");
  const contact = String(formData.get("contact") ?? "");
  const intent = formData.get("intent");

  if (!orderInput.trim()) return { error: "Please enter your order number." };
  if (!contact.trim() && !orderInput.includes("t=")) return { error: "Please enter the email or phone number you used at checkout." };

  const found = await findOrder(orderInput, contact);
  if (!found) return { error: NOT_FOUND };

  if (intent === "email") {
    if (!found.id) return { error: "Please enter your order number with your email or phone to get the link by email." };
    const baseUrl = await siteUrl();
    const orderId = found.id;
    after(() => sendTrackingLinkEmail(orderId, baseUrl));
    return { sent: "We've sent the tracking link to the email address on this order." };
  }

  redirect(trackingPath(found.orderNumber, found.token));
}

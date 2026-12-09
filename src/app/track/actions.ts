"use server";

import { redirect } from "next/navigation";
import { after } from "next/server";
import { prisma } from "@/lib/prisma";
import { newTrackingToken, normalizePhone, trackingPath } from "@/lib/checkout-contact";
import { siteUrl } from "@/lib/email";
import { sendTrackingLinkEmail } from "@/lib/order-emails";

// Status-only view of an order: safe to show to anyone who knows the order
// number, phone or email, so it carries no name, address, items or prices.
export type OrderStatusResult = {
  id: string;
  orderNumber: string;
  createdAt: string;
  status: string;
  itemCount: number;
  canEmail: boolean;
};

export type LookupState = {
  error?: string;
  sent?: string;
  query?: string;
  results?: OrderStatusResult[];
} | null;

const MAX_RESULTS = 10;

// A pasted tracking link: /track/<orderNumber>?t=<token>
function parseTrackingLink(raw: string): { orderNumber: string; token: string } | null {
  const m = raw.match(/track\/(\d+)\?(?:.*&)?t=([A-Za-z0-9_-]+)/);
  return m ? { orderNumber: m[1], token: m[2] } : null;
}

async function ensureToken(order: { id: string; trackingToken: string | null }) {
  return (
    order.trackingToken ??
    (await prisma.order.update({ where: { id: order.id }, data: { trackingToken: newTrackingToken() } })).trackingToken!
  );
}

// Orders matching one detail: an order number, a phone number or an email.
async function findOrders(query: string) {
  const q = query.trim();
  const select = {
    id: true,
    orderNumber: true,
    createdAt: true,
    status: true,
    contactEmail: true,
    user: { select: { email: true } },
    _count: { select: { items: true } },
  } as const;

  if (q.includes("@")) {
    const email = q.toLowerCase();
    return prisma.order.findMany({
      where: {
        OR: [
          { contactEmail: { equals: email, mode: "insensitive" } },
          { contactEmail: null, user: { email: { equals: email, mode: "insensitive" } } },
        ],
      },
      orderBy: { createdAt: "desc" },
      take: MAX_RESULTS,
      select,
    });
  }

  const digits = q.replace(/^#/, "");
  const phone = normalizePhone(digits);
  if (!/^\+?\d{4,15}$/.test(phone)) return null;
  // Phone numbers may be saved with or without the +960 country code.
  const local = phone.replace(/^\+?960/, "");
  const phones = [...new Set([phone, local, `+960${local}`, `960${local}`])];
  return prisma.order.findMany({
    where: {
      OR: [
        { orderNumber: phone.replace(/^\+/, "") },
        { contactPhone: { in: phones } },
        { contactPhone: null, user: { phone: { in: phones } } },
      ],
    },
    orderBy: { createdAt: "desc" },
    take: MAX_RESULTS,
    select,
  });
}

export async function lookupOrder(_prev: LookupState, formData: FormData): Promise<LookupState> {
  const query = String(formData.get("query") ?? "").trim();
  const contact = String(formData.get("contact") ?? "").trim();
  const intent = String(formData.get("intent") ?? "search");

  // "Email me the link" for one order from the results.
  if (intent.startsWith("email:")) {
    const orderId = intent.slice("email:".length);
    const order = await prisma.order.findUnique({ where: { id: orderId }, select: { id: true } });
    const prev = _prev?.results ?? [];
    if (!order) return { ..._prev, error: "That order could not be found." };
    const baseUrl = await siteUrl();
    after(() => sendTrackingLinkEmail(order.id, baseUrl));
    return {
      ..._prev,
      results: prev,
      error: undefined,
      sent: "We've emailed the full tracking link to the email address on that order.",
    };
  }

  if (!query) return { error: "Enter your order number, phone number or email." };

  const link = parseTrackingLink(query);
  if (link) redirect(trackingPath(link.orderNumber, link.token));

  // Order number plus the matching phone/email opens the full order page directly.
  if (contact) {
    const order = await prisma.order.findUnique({
      where: { orderNumber: query.replace(/^#/, "").replace(/\s+/g, "") },
      select: { id: true, orderNumber: true, trackingToken: true, contactEmail: true, contactPhone: true, user: { select: { email: true, phone: true } } },
    });
    const email = contact.toLowerCase();
    const phone = normalizePhone(contact).replace(/^\+?960/, "");
    const matches =
      order &&
      ([order.contactEmail, order.user.email].some((e) => e?.toLowerCase() === email) ||
        [order.contactPhone, order.user.phone].some((p) => p && normalizePhone(p).replace(/^\+?960/, "") === phone));
    if (!order || !matches) {
      return { query, error: "That order number and email/phone don't match. Check both and try again." };
    }
    redirect(trackingPath(order.orderNumber, await ensureToken(order)));
  }

  const orders = await findOrders(query);
  if (orders === null) return { query, error: "Enter a valid order number, phone number or email." };
  if (orders.length === 0) {
    return { query, error: "No orders found. Check the order number, phone or email you used when ordering." };
  }

  return {
    query,
    results: orders.map((o) => ({
      id: o.id,
      orderNumber: o.orderNumber,
      createdAt: o.createdAt.toISOString(),
      status: o.status,
      itemCount: o._count.items,
      canEmail: !!o.contactEmail,
    })),
  };
}

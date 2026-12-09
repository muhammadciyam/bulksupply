"use server";

import { redirect } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { normalizePhone, tokenMatches, trackingPath } from "@/lib/checkout-contact";
import { grantOrderInvoice, grantPhoneInvoices, orderEmails, orderPhones } from "@/lib/invoice-access";

export type InvoiceAccessState = { error?: string } | null;

// Both actions start from a tracking page, so they first re-check its secret link.
async function trackedOrder(formData: FormData) {
  const orderNumber = String(formData.get("orderNumber") ?? "");
  const token = String(formData.get("token") ?? "");
  const order = await prisma.order.findUnique({
    where: { orderNumber },
    select: {
      id: true,
      orderNumber: true,
      trackingToken: true,
      contactEmail: true,
      contactPhone: true,
      invoice: { select: { id: true } },
      user: { select: { email: true, phone: true } },
    },
  });
  if (!order || !tokenMatches(order.trackingToken, token)) return null;
  return { order, token };
}

export async function unlockInvoiceByEmail(_prev: InvoiceAccessState, formData: FormData): Promise<InvoiceAccessState> {
  const tracked = await trackedOrder(formData);
  if (!tracked) return { error: "This tracking link is no longer valid. Please reload the page." };
  if (!tracked.order.invoice) return { error: "The invoice for this order isn't ready yet." };

  const email = String(formData.get("email") ?? "").trim().toLowerCase();
  if (!email) return { error: "Please enter your email address." };
  if (!orderEmails(tracked.order).includes(email)) {
    return { error: "That email doesn't match this order. Use the email you gave at checkout." };
  }

  await grantOrderInvoice(tracked.order.id);
  redirect(`/track/${tracked.order.orderNumber}/invoice?t=${tracked.token}`);
}

export async function unlockInvoicesByPhone(_prev: InvoiceAccessState, formData: FormData): Promise<InvoiceAccessState> {
  const tracked = await trackedOrder(formData);
  if (!tracked) return { error: "This tracking link is no longer valid. Please reload the page." };

  const phone = normalizePhone(String(formData.get("phone") ?? ""));
  if (!phone) return { error: "Please enter your phone number." };
  if (!orderPhones(tracked.order).includes(phone)) {
    return { error: "That phone number doesn't match this order. Use the number you gave at checkout." };
  }

  await grantPhoneInvoices(phone);
  redirect(`${trackingPath(tracked.order.orderNumber, tracked.token)}#invoices`);
}

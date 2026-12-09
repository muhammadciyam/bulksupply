import { createHmac, timingSafeEqual } from "crypto";
import { cookies } from "next/headers";
import { normalizePhone } from "@/lib/checkout-contact";

// Invoice access for customers without an account, remembered in signed,
// httpOnly cookies for an hour:
// - email check on a tracking page  -> that one order's invoice
// - phone check on a tracking page  -> every invoice for that phone number
// Both checks need a valid tracking link first, so knowing a phone number or
// email alone never reveals invoices.

const MAX_AGE = 60 * 60;
const ORDER_COOKIE = "inv_order";
const PHONE_COOKIE = "inv_phone";

function sign(value: string): string {
  const secret = process.env.AUTH_SECRET;
  if (!secret) throw new Error("AUTH_SECRET is not set");
  return createHmac("sha256", secret).update(value).digest("base64url");
}

function signed(value: string): string {
  return `${value}.${sign(value)}`;
}

function verify(cookie: string | undefined): string | null {
  if (!cookie) return null;
  const i = cookie.lastIndexOf(".");
  if (i <= 0) return null;
  const value = cookie.slice(0, i);
  const a = Buffer.from(cookie.slice(i + 1));
  const b = Buffer.from(sign(value));
  return a.length === b.length && timingSafeEqual(a, b) ? value : null;
}

const cookieOptions = { httpOnly: true, sameSite: "lax" as const, secure: process.env.NODE_ENV === "production", path: "/", maxAge: MAX_AGE };

// Several orders can be unlocked by email; keep them all, newest first.
export async function grantOrderInvoice(orderId: string) {
  const jar = await cookies();
  const current = verify(jar.get(ORDER_COOKIE)?.value)?.split(",") ?? [];
  const ids = [orderId, ...current.filter((id) => id !== orderId)].slice(0, 20);
  jar.set(ORDER_COOKIE, signed(ids.join(",")), cookieOptions);
}

export async function grantPhoneInvoices(phone: string) {
  (await cookies()).set(PHONE_COOKIE, signed(normalizePhone(phone)), cookieOptions);
}

export async function unlockedOrderIds(): Promise<Set<string>> {
  const value = verify((await cookies()).get(ORDER_COOKIE)?.value);
  return new Set(value ? value.split(",") : []);
}

export async function unlockedPhone(): Promise<string | null> {
  return verify((await cookies()).get(PHONE_COOKIE)?.value);
}

// The phone numbers an order is known by: checkout contact and the account's.
export function orderPhones(order: { contactPhone: string | null; user: { phone: string } }): string[] {
  return [order.contactPhone, order.user.phone].filter((p): p is string => !!p).map(normalizePhone);
}

export function orderEmails(order: { contactEmail: string | null; user: { email: string } }): string[] {
  return [order.contactEmail, order.user.email].filter((e): e is string => !!e).map((e) => e.trim().toLowerCase());
}

export async function canViewInvoice(order: {
  id: string;
  contactPhone: string | null;
  user: { phone: string };
}): Promise<boolean> {
  if ((await unlockedOrderIds()).has(order.id)) return true;
  const phone = await unlockedPhone();
  return !!phone && orderPhones(order).includes(phone);
}

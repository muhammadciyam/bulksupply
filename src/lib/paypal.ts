import { prisma } from "./prisma";
import { orderTotal } from "./tax";
import type { PaypalPublicConfig } from "./paypal-config";

// PayPal Orders v2 over REST, server side only (the secret never reaches the browser).
// Env: PAYPAL_CLIENT_ID, PAYPAL_CLIENT_SECRET, PAYPAL_ENV = "sandbox" (default) | "live".
// PayPal has no MVR, so orders are charged in USD at AppSettings.paypalMvrPerUsd.

export const PAYPAL_CURRENCY = "USD";

export function paypalConfigured(): boolean {
  return !!process.env.PAYPAL_CLIENT_ID && !!process.env.PAYPAL_CLIENT_SECRET;
}

function apiBase() {
  return process.env.PAYPAL_ENV === "live" ? "https://api-m.paypal.com" : "https://api-m.sandbox.paypal.com";
}

// What the browser needs to offer PayPal, or null when PayPal is off: the full
// integration when API keys are set, else a pay link when a PayPal email or
// PayPal.me name is saved.
export async function getPaypalPublicConfig(): Promise<PaypalPublicConfig | null> {
  const s = await prisma.appSettings.findUnique({
    where: { id: "singleton" },
    select: { paypalMvrPerUsd: true, paypalMeName: true, paypalEmail: true },
  });
  const mvrPerUsd = s?.paypalMvrPerUsd && s.paypalMvrPerUsd > 0 ? s.paypalMvrPerUsd : 15.42;
  if (paypalConfigured()) return { mode: "api", clientId: process.env.PAYPAL_CLIENT_ID!, mvrPerUsd };
  if (s?.paypalEmail || s?.paypalMeName) {
    return { mode: "link", email: s.paypalEmail ?? null, meName: s.paypalMeName ?? null, mvrPerUsd };
  }
  return null;
}

export async function getMvrPerUsd(): Promise<number> {
  const s = await prisma.appSettings.findUnique({ where: { id: "singleton" }, select: { paypalMvrPerUsd: true } });
  const rate = s?.paypalMvrPerUsd ?? 15.42;
  return rate > 0 ? rate : 15.42;
}

// MVR -> USD, rounded to the cent (the browser shows the same estimate).
export function toUsd(mvr: number, mvrPerUsd: number): number {
  return Math.round((mvr / mvrPerUsd) * 100) / 100;
}

// The USD amount PayPal must charge for an order right now.
export async function usdDueFor(order: { items: { amount: number }[]; taxMode?: string | null; taxAmount?: number | null }) {
  const mvr = orderTotal(order);
  const rate = await getMvrPerUsd();
  return { mvr, usd: toUsd(mvr, rate), rate };
}

let cachedToken: { value: string; expiresAt: number } | null = null;

async function accessToken(): Promise<string> {
  if (cachedToken && cachedToken.expiresAt > Date.now() + 60_000) return cachedToken.value;
  const auth = Buffer.from(`${process.env.PAYPAL_CLIENT_ID}:${process.env.PAYPAL_CLIENT_SECRET}`).toString("base64");
  const res = await fetch(`${apiBase()}/v1/oauth2/token`, {
    method: "POST",
    headers: { Authorization: `Basic ${auth}`, "Content-Type": "application/x-www-form-urlencoded" },
    body: "grant_type=client_credentials",
    cache: "no-store",
  });
  if (!res.ok) throw new PaypalError(`PayPal sign-in failed (${res.status}). Check PAYPAL_CLIENT_ID / PAYPAL_CLIENT_SECRET.`);
  const data = (await res.json()) as { access_token: string; expires_in: number };
  cachedToken = { value: data.access_token, expiresAt: Date.now() + data.expires_in * 1000 };
  return data.access_token;
}

export class PaypalError extends Error {
  constructor(
    message: string,
    public issue?: string // PayPal's error code, e.g. INSTRUMENT_DECLINED
  ) {
    super(message);
  }
}

async function call<T>(path: string, init: { method: string; body?: unknown; requestId?: string }): Promise<T> {
  const res = await fetch(`${apiBase()}${path}`, {
    method: init.method,
    headers: {
      Authorization: `Bearer ${await accessToken()}`,
      "Content-Type": "application/json",
      Prefer: "return=representation",
      ...(init.requestId ? { "PayPal-Request-Id": init.requestId } : {}),
    },
    body: init.body === undefined ? undefined : JSON.stringify(init.body),
    cache: "no-store",
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const issue: string | undefined = data?.details?.[0]?.issue ?? data?.name;
    throw new PaypalError(data?.details?.[0]?.description ?? data?.message ?? `PayPal error ${res.status}`, issue);
  }
  return data as T;
}

export type PaypalCapture = {
  id: string;
  status: "COMPLETED" | "PENDING" | "DECLINED" | "FAILED" | string;
  amount: { currency_code: string; value: string };
  custom_id?: string;
};

type PaypalOrder = {
  id: string;
  status: string;
  purchase_units?: { custom_id?: string; payments?: { captures?: PaypalCapture[] } }[];
};

export async function createPaypalOrder(args: {
  orderId: string;
  orderNumber: string;
  usd: number;
  brandName: string;
}): Promise<string> {
  const order = await call<PaypalOrder>("/v2/checkout/orders", {
    method: "POST",
    body: {
      intent: "CAPTURE",
      purchase_units: [
        {
          reference_id: args.orderId,
          custom_id: args.orderId,
          // Unique per shop order: PayPal refuses to capture a second payment for it.
          invoice_id: `BS-${args.orderNumber}`,
          description: `${args.brandName} order #${args.orderNumber}`.slice(0, 127),
          amount: { currency_code: PAYPAL_CURRENCY, value: args.usd.toFixed(2) },
        },
      ],
      payment_source: {
        paypal: {
          experience_context: {
            brand_name: args.brandName.slice(0, 127),
            shipping_preference: "NO_SHIPPING",
            user_action: "PAY_NOW",
          },
        },
      },
    },
  });
  return order.id;
}

// Captures an approved PayPal order and returns its capture. An order captured
// before (e.g. a retried request) is read back instead of failing.
export async function capturePaypalOrder(paypalOrderId: string): Promise<{ capture: PaypalCapture; customId?: string }> {
  let order: PaypalOrder;
  try {
    order = await call<PaypalOrder>(`/v2/checkout/orders/${encodeURIComponent(paypalOrderId)}/capture`, {
      method: "POST",
      body: {},
      requestId: `capture-${paypalOrderId}`,
    });
  } catch (e) {
    if (e instanceof PaypalError && e.issue === "ORDER_ALREADY_CAPTURED") {
      order = await call<PaypalOrder>(`/v2/checkout/orders/${encodeURIComponent(paypalOrderId)}`, { method: "GET" });
    } else throw e;
  }
  const unit = order.purchase_units?.[0];
  const capture = unit?.payments?.captures?.[0];
  if (!capture) throw new PaypalError("PayPal did not return a payment for this order.");
  return { capture, customId: unit?.custom_id ?? capture.custom_id };
}

export async function refundPaypalCapture(captureId: string): Promise<{ id: string; status: string }> {
  return call(`/v2/payments/captures/${encodeURIComponent(captureId)}/refund`, {
    method: "POST",
    body: {},
    requestId: `refund-${captureId}`,
  });
}

// What the browser needs to offer PayPal (shared by server and client code).
//  - "api":  full integration with PayPal buttons; payments are confirmed automatically.
//  - "link": no API keys, just the shop's PayPal email (or a PayPal.me name);
//    customers pay on PayPal and upload the receipt.
export type PaypalPublicConfig =
  | { mode: "api"; clientId: string; mvrPerUsd: number }
  | { mode: "link"; email: string | null; meName: string | null; mvrPerUsd: number };

export function usdEstimate(mvr: number, mvrPerUsd: number) {
  return Math.round((mvr / mvrPerUsd) * 100) / 100;
}

// paypal.me page with the amount filled in.
export function paypalMeUrl(meName: string, usd: number) {
  return `https://www.paypal.com/paypalme/${encodeURIComponent(meName)}/${usd.toFixed(2)}USD`;
}

// Where a "link" customer pays. With an email, PayPal's own checkout page opens with
// the amount AND the order number filled in, so nothing has to be typed; otherwise
// the PayPal.me page with the amount.
export function paypalPayUrl(
  config: Extract<PaypalPublicConfig, { mode: "link" }>,
  usd: number,
  order?: { orderNumber?: string; returnUrl?: string }
): string {
  if (config.email) {
    const q = new URLSearchParams({
      cmd: "_xclick",
      business: config.email,
      item_name: order?.orderNumber ? `Bulk Supply order #${order.orderNumber}` : "Bulk Supply order",
      amount: usd.toFixed(2),
      currency_code: "USD",
      no_shipping: "1",
      charset: "utf-8",
    });
    if (order?.orderNumber) q.set("invoice", `BS-${order.orderNumber}`);
    if (order?.returnUrl) {
      q.set("return", order.returnUrl);
      q.set("cancel_return", order.returnUrl);
    }
    return `https://www.paypal.com/cgi-bin/webscr?${q.toString()}`;
  }
  return paypalMeUrl(config.meName ?? "", usd);
}

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
export function parsePaypalEmail(input: string): string | null {
  const v = input.trim().toLowerCase();
  return EMAIL_RE.test(v) && v.length <= 254 ? v : null;
}

// Accepts "name", "paypal.me/name" or a full https://www.paypal.com/paypalme/name link.
export function parsePaypalMeName(input: string): string | null {
  const m = input.trim().match(/^(?:https?:\/\/)?(?:www\.)?(?:paypal\.me\/|paypal\.com\/paypalme\/)?@?([A-Za-z0-9]{1,20})\/?$/i);
  return m ? m[1] : null;
}

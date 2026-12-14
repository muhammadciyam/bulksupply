// What the browser needs to offer PayPal (shared by server and client code).
//  - "api":  full integration with PayPal buttons; payments are confirmed automatically.
//  - "link": no API keys, just a PayPal.me name; customers pay there and upload the receipt.
export type PaypalPublicConfig =
  | { mode: "api"; clientId: string; mvrPerUsd: number }
  | { mode: "link"; meName: string; mvrPerUsd: number };

export function usdEstimate(mvr: number, mvrPerUsd: number) {
  return Math.round((mvr / mvrPerUsd) * 100) / 100;
}

// paypal.me page with the amount filled in.
export function paypalMeUrl(meName: string, usd: number) {
  return `https://www.paypal.com/paypalme/${encodeURIComponent(meName)}/${usd.toFixed(2)}USD`;
}

// Accepts "name", "paypal.me/name" or a full https://www.paypal.com/paypalme/name link.
export function parsePaypalMeName(input: string): string | null {
  const m = input.trim().match(/^(?:https?:\/\/)?(?:www\.)?(?:paypal\.me\/|paypal\.com\/paypalme\/)?@?([A-Za-z0-9]{1,20})\/?$/i);
  return m ? m[1] : null;
}

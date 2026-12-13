"use client";

import { useRouter } from "next/navigation";
import { PayPalPay, type PaypalPublicConfig } from "./PayPalPay";

// "Pay online now" box for an order awaiting payment; refreshes the page once paid.
export function PayOnlineCard({
  orderId,
  token,
  amountMvr,
  config,
}: {
  orderId: string;
  token?: string | null;
  amountMvr: number;
  config: PaypalPublicConfig;
}) {
  const router = useRouter();
  return (
    <div className="rounded-lg border border-[#ffc439] bg-[#ffc439]/10 p-3 sm:p-4">
      <p className="mb-1 text-sm font-semibold text-gray-800">Pay online now</p>
      <p className="mb-3 text-xs text-gray-500">
        Fastest way: pay with PayPal or a debit / credit card and your payment is confirmed instantly. No slip needed.
      </p>
      <PayPalPay orderId={orderId} token={token} amountMvr={amountMvr} config={config} onPaid={() => router.refresh()} />
    </div>
  );
}

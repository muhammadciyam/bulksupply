"use client";

import { useEffect, useRef, useState } from "react";
import { CheckCircle2, ExternalLink, Loader2, ShieldCheck } from "lucide-react";
import { formatMVR } from "@/lib/format";
import { paypalPayUrl, usdEstimate, type PaypalPublicConfig } from "@/lib/paypal-config";

export { usdEstimate, type PaypalPublicConfig };

// Minimal typing for the parts of the PayPal JS SDK used here.
type PaypalButtons = {
  render: (el: HTMLElement) => Promise<void>;
  close: () => Promise<void>;
  isEligible: () => boolean;
};
type PaypalSdk = {
  Buttons: (opts: {
    style?: Record<string, string | number | boolean>;
    createOrder: () => Promise<string>;
    onApprove: (data: { orderID: string }, actions: { restart: () => Promise<void> }) => Promise<void>;
    onCancel?: () => void;
    onError?: (err: unknown) => void;
  }) => PaypalButtons;
};
declare global {
  interface Window {
    paypal?: PaypalSdk;
  }
}

let sdkPromise: Promise<PaypalSdk> | null = null;
let sdkClientId = "";

// Loads https://www.paypal.com/sdk/js once per page.
function loadSdk(clientId: string): Promise<PaypalSdk> {
  if (sdkPromise && sdkClientId === clientId) return sdkPromise;
  sdkClientId = clientId;
  sdkPromise = new Promise((resolve, reject) => {
    const script = document.createElement("script");
    script.src = `https://www.paypal.com/sdk/js?client-id=${encodeURIComponent(clientId)}&currency=USD&intent=capture&components=buttons&enable-funding=card`;
    script.async = true;
    script.onload = () => (window.paypal ? resolve(window.paypal) : reject(new Error("PayPal did not load")));
    script.onerror = () => {
      sdkPromise = null;
      reject(new Error("Could not load PayPal. Check your connection and try again."));
    };
    document.head.appendChild(script);
  });
  return sdkPromise;
}

type PayProps = {
  orderId: string;
  orderNumber?: string;
  token?: string | null;
  amountMvr: number;
  config: PaypalPublicConfig;
  onPaid?: (status: "paid" | "review") => void;
};

// Pay one order with PayPal: buttons with automatic confirmation when the shop
// has API keys, otherwise a PayPal.me link and a receipt upload.
export function PayPalPay(props: PayProps) {
  const { config } = props;
  return config.mode === "api" ? <PayPalButtons {...props} config={config} /> : <PayPalMeLink {...props} config={config} />;
}

function AmountBox({ amountMvr, mvrPerUsd }: { amountMvr: number; mvrPerUsd: number }) {
  return (
    <div className="flex flex-wrap items-baseline justify-between gap-2 rounded-lg bg-gray-50 px-3 py-2 text-sm">
      <span className="text-gray-600">MVR {formatMVR(amountMvr)} is charged as</span>
      <span className="font-bold text-brand-navy">USD {usdEstimate(amountMvr, mvrPerUsd).toFixed(2)}</span>
      <span className="w-full text-[11px] text-gray-400">
        PayPal can&apos;t charge in MVR, so we convert at {mvrPerUsd} MVR = 1 USD.
      </span>
    </div>
  );
}

// No API keys: send the customer to PayPal to pay the shop's account (by email,
// or its PayPal.me page) with the amount filled in.
function PayPalMeLink({
  orderNumber,
  token,
  amountMvr,
  config,
}: PayProps & { config: Extract<PaypalPublicConfig, { mode: "link" }> }) {
  const usd = usdEstimate(amountMvr, config.mvrPerUsd);
  // After paying, PayPal sends the customer back to upload the receipt: their
  // tracking page (guest) or their orders (logged in). Set on click, as the
  // site's address is only known in the browser.
  const backPath = orderNumber && token ? `/track/${orderNumber}?t=${encodeURIComponent(token)}` : "/account/orders";
  return (
    <div className="space-y-2">
      <AmountBox amountMvr={amountMvr} mvrPerUsd={config.mvrPerUsd} />
      <a
        href={paypalPayUrl(config, usd, { orderNumber })}
        onClick={(e) => {
          e.currentTarget.href = paypalPayUrl(config, usd, { orderNumber, returnUrl: window.location.origin + backPath });
        }}
        target="_blank"
        rel="noopener noreferrer"
        className="flex w-full items-center justify-center gap-2 rounded-full bg-[#ffc439] px-4 py-3 text-sm font-bold text-[#003087] shadow-sm hover:brightness-95"
      >
        Pay USD {usd.toFixed(2)} with <span className="italic">PayPal</span> <ExternalLink size={14} />
      </a>
      <ol className="list-decimal space-y-0.5 pl-5 text-xs text-gray-600">
        <li>
          Pay on PayPal with your PayPal account or a debit / credit card
          {config.email ? <> to <strong>{config.email}</strong></> : null}.
        </li>
        {orderNumber && !config.email && (
          <li>
            In the PayPal note, write <strong>Order #{orderNumber}</strong>.
          </li>
        )}
        {config.email && (
          <li>
            If the button doesn&apos;t open, use <strong>Send</strong> in the PayPal app or at paypal.com: send{" "}
            <strong>USD {usd.toFixed(2)}</strong> to <strong>{config.email}</strong>
            {orderNumber ? (
              <>
                {" "}with the note <strong>Order #{orderNumber}</strong>
              </>
            ) : null}
            .
          </li>
        )}
        <li>Take a screenshot of the PayPal receipt and upload it as your payment slip. We confirm it shortly.</li>
      </ol>
    </div>
  );
}

// PayPal / card buttons for one order. The server creates and captures the
// payment, checks the amount and marks the order paid.
function PayPalButtons({
  orderId,
  token,
  amountMvr,
  config,
  onPaid,
}: PayProps & { config: Extract<PaypalPublicConfig, { mode: "api" }> }) {
  const box = useRef<HTMLDivElement>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [done, setDone] = useState<"paid" | "review" | null>(null);
  const onPaidRef = useRef(onPaid);
  useEffect(() => {
    onPaidRef.current = onPaid;
  }, [onPaid]);

  useEffect(() => {
    let buttons: PaypalButtons | null = null;
    let cancelled = false;
    loadSdk(config.clientId)
      .then((paypal) => {
        if (cancelled || !box.current) return;
        buttons = paypal.Buttons({
          style: { layout: "vertical", shape: "pill", label: "pay", height: 44 },
          createOrder: async () => {
            setError("");
            const res = await fetch(`/api/orders/${orderId}/paypal`, {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ token }),
            });
            const data = await res.json().catch(() => ({}));
            if (!res.ok) {
              setError(data.error ?? "Could not start the payment.");
              throw new Error(data.error ?? "create failed");
            }
            return data.paypalOrderId as string;
          },
          onApprove: async (data, actions) => {
            setBusy(true);
            const res = await fetch(`/api/orders/${orderId}/paypal/capture`, {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ token, paypalOrderId: data.orderID }),
            });
            const result = await res.json().catch(() => ({}));
            setBusy(false);
            if (res.ok) {
              setDone(result.status);
              onPaidRef.current?.(result.status);
              return;
            }
            setError(result.error ?? "The payment could not be completed.");
            // Declined card: let PayPal show the buyer another way to pay.
            if (result.retry) await actions.restart();
          },
          onCancel: () => setError("Payment cancelled. You can try again whenever you're ready."),
          onError: (err) => {
            console.error("PayPal error", err);
            setError((prev) => prev || "Something went wrong with PayPal. Please try again.");
          },
        });
        return buttons.render(box.current);
      })
      .catch((e: unknown) => {
        if (!cancelled) setError(e instanceof Error ? e.message : "Could not load PayPal.");
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
      buttons?.close().catch(() => {});
    };
  }, [config.clientId, orderId, token]);

  if (done) {
    return done === "paid" ? (
      <p className="flex items-center gap-2 rounded-lg bg-emerald-50 px-3 py-3 text-sm font-medium text-emerald-700">
        <CheckCircle2 size={18} /> Payment received. Thank you! Your order is now being prepared.
      </p>
    ) : (
      <p className="rounded-lg bg-amber-50 px-3 py-3 text-sm text-amber-800">
        We received your PayPal payment and our team will confirm it shortly.
      </p>
    );
  }

  return (
    <div className="space-y-2">
      <AmountBox amountMvr={amountMvr} mvrPerUsd={config.mvrPerUsd} />
      <div className="relative min-h-[3rem]">
        {(loading || busy) && (
          <div className="absolute inset-0 z-10 flex items-center justify-center gap-2 rounded-lg bg-white/80 text-sm text-gray-500">
            <Loader2 size={16} className="animate-spin" /> {busy ? "Confirming your payment…" : "Loading PayPal…"}
          </div>
        )}
        <div ref={box} />
      </div>
      {error && <p className="rounded-md bg-red-50 px-3 py-2 text-xs text-brand-red">{error}</p>}
      <p className="flex items-center gap-1 text-[11px] text-gray-400">
        <ShieldCheck size={12} /> Pay with your PayPal account or any debit / credit card. We never see your card details.
      </p>
    </div>
  );
}

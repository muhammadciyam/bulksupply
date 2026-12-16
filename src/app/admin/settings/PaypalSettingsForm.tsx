"use client";

import { useState, useTransition } from "react";
import { updatePaypalRate } from "../actions";

export function PaypalSettingsForm({
  initialRate,
  initialMeName,
  initialEmail,
  status,
}: {
  initialRate: number;
  initialMeName: string | null;
  initialEmail: string | null;
  status: { configured: boolean; live: boolean };
}) {
  const [rate, setRate] = useState(String(initialRate));
  const [meName, setMeName] = useState(initialMeName ?? "");
  const [savedMe, setSavedMe] = useState(initialMeName ?? "");
  const [email, setEmail] = useState(initialEmail ?? "");
  const [savedEmail, setSavedEmail] = useState(initialEmail ?? "");
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState("");
  const [saved, setSaved] = useState(false);
  const n = Number(rate);
  const example = n > 0 ? (1000 / n).toFixed(2) : "–";

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    setSaved(false);
    startTransition(async () => {
      const res = await updatePaypalRate(Number(rate), meName, email);
      if (res.error) setError(res.error);
      else {
        setSaved(true);
        setSavedMe(meName.trim());
        setSavedEmail(email.trim().toLowerCase());
      }
    });
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-3">
      <p
        className={`rounded px-3 py-2 text-xs font-medium ${
          !status.configured
            ? "bg-gray-100 text-gray-600"
            : status.live
              ? "bg-emerald-50 text-emerald-700"
              : "bg-amber-50 text-amber-700"
        }`}
      >
        {!status.configured
          ? savedEmail
            ? `On: customers pay ${savedEmail} on PayPal (amount and order number filled in) and upload the receipt for you to check.`
            : savedMe
              ? "On (PayPal.me link): customers pay at your PayPal.me page and upload the receipt for you to check."
              : "Off. Enter your PayPal email below to turn it on, or add PAYPAL_CLIENT_ID and PAYPAL_CLIENT_SECRET for automatic payments."
          : status.live
            ? "Connected (live): customers can pay with PayPal or card."
            : "Connected in sandbox (test) mode: payments are not real. Set PAYPAL_ENV=live with live keys to take real payments."}
      </p>
      {!status.configured && (
        <div>
          <label htmlFor="paypal-email" className="block text-xs text-gray-500 mb-1">
            PayPal email
          </label>
          <input
            id="paypal-email"
            type="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="you@example.com"
            className="w-full max-w-sm border border-gray-300 rounded px-3 py-2 bg-gray-50 text-sm"
          />
          <p className="mt-1 text-[11px] text-gray-400">
            The email of the PayPal account that receives the money. Leave empty to hide PayPal at checkout.
          </p>
        </div>
      )}
      {!status.configured && !email.trim() && (
        <div>
          <label className="block text-xs text-gray-500 mb-1">Or a PayPal.me name</label>
          <div className="flex items-center rounded border border-gray-300 bg-gray-50 text-sm">
            <span className="pl-3 text-gray-400">paypal.me/</span>
            <input
              value={meName}
              onChange={(e) => setMeName(e.target.value)}
              placeholder="yourname"
              className="w-full bg-transparent px-1 py-2 outline-none"
            />
          </div>
          <p className="mt-1 text-[11px] text-gray-400">
            Used only when no PayPal email is set. Create one free at paypal.me.
          </p>
        </div>
      )}
      <div>
        <label className="block text-xs text-gray-500 mb-1">MVR per 1 USD</label>
        <input
          type="number"
          step="0.0001"
          min={1}
          value={rate}
          onChange={(e) => setRate(e.target.value)}
          className="w-32 border border-gray-300 rounded px-3 py-2 bg-gray-50 text-sm"
        />
        <p className="mt-1 text-[11px] text-gray-400">An MVR 1,000 order is charged USD {example} on PayPal.</p>
      </div>
      {error && <p className="text-sm text-brand-red">{error}</p>}
      {saved && <p className="text-sm text-brand-green">PayPal settings saved.</p>}
      <button
        type="submit"
        disabled={pending}
        className="bg-brand-green hover:bg-brand-green-dark text-white font-semibold px-5 py-2 rounded text-sm disabled:opacity-60"
      >
        {pending ? "Saving..." : "Save"}
      </button>
    </form>
  );
}

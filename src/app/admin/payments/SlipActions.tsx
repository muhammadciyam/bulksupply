"use client";

import { useState, useTransition } from "react";
import { Check, X } from "lucide-react";
import { verifyPaymentSlip, rejectPaymentSlip } from "../actions";
import { isNextNavigationSignal } from "@/lib/is-redirect-error";

export function SlipActions({ orderId }: { orderId: string }) {
  const [pending, startTransition] = useTransition();
  const [rejecting, setRejecting] = useState(false);
  const [reason, setReason] = useState("");
  const [error, setError] = useState("");

  function run(fn: () => Promise<void>) {
    setError("");
    startTransition(async () => {
      try {
        await fn();
        setRejecting(false);
        setReason("");
      } catch (e) {
        if (isNextNavigationSignal(e)) throw e;
        setError(e instanceof Error ? e.message : "Something went wrong");
      }
    });
  }

  return (
    <div className="space-y-1.5">
      <div className="flex items-center justify-end gap-1.5">
        <button
          onClick={() => run(() => verifyPaymentSlip(orderId))}
          disabled={pending}
          className="flex items-center gap-1 rounded bg-brand-green px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-brand-green-dark disabled:opacity-60"
        >
          <Check size={13} /> {pending && !rejecting ? "..." : "Verify"}
        </button>
        <button
          onClick={() => setRejecting((v) => !v)}
          disabled={pending}
          className="flex items-center gap-1 rounded border border-red-200 px-2.5 py-1 text-[11px] font-semibold text-brand-red hover:bg-red-50 disabled:opacity-60"
        >
          <X size={13} /> Reject
        </button>
      </div>
      {rejecting && (
        <div className="flex items-center gap-1.5">
          <input
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            placeholder="Reason (shown to customer)"
            className="min-w-0 flex-1 rounded border border-gray-300 bg-gray-50 px-2 py-1 text-xs"
          />
          <button
            onClick={() => run(() => rejectPaymentSlip(orderId, reason))}
            disabled={pending || !reason.trim()}
            className="rounded bg-brand-red px-2.5 py-1 text-[11px] font-semibold text-white disabled:opacity-60"
          >
            {pending ? "..." : "Confirm"}
          </button>
        </div>
      )}
      {error && <p className="text-right text-[11px] text-brand-red">{error}</p>}
    </div>
  );
}

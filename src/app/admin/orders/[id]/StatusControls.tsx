"use client";

import { useState, useTransition } from "react";
import { Check, Lock } from "lucide-react";
import { ORDER_STEPS } from "@/lib/format";
import { updateOrderStatus } from "../../actions";
import { isNextNavigationSignal } from "@/lib/is-redirect-error";
import type { OrderStatus } from "@prisma/client";

export function StatusControls({
  orderId,
  currentStatus,
  allowedStatuses,
}: {
  orderId: string;
  currentStatus: string;
  allowedStatuses: OrderStatus[];
}) {
  const [status, setLocalStatus] = useState(currentStatus);
  const [prevCurrentStatus, setPrevCurrentStatus] = useState(currentStatus);
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState("");

  // Stay in sync if the server sends a fresh currentStatus (e.g. after
  // revalidation, or a change made by another staff member).
  if (currentStatus !== prevCurrentStatus) {
    setPrevCurrentStatus(currentStatus);
    setLocalStatus(currentStatus);
  }

  const stepIndex = ORDER_STEPS.findIndex((s) => s.key === status);
  const isCancelled = status === "CANCELLED";
  const isComplete = status === "COMPLETE";
  const isFinalized = isCancelled || isComplete;
  const canCancel = allowedStatuses.includes("CANCELLED" as OrderStatus) && !isFinalized;

  function setStatus(next: OrderStatus) {
    if (!allowedStatuses.includes(next) || isFinalized) return;
    setError("");
    const prevStatus = status;
    // Optimistic: reflect the new status immediately, revert if the
    // server rejects it (e.g. a permission check fails).
    setLocalStatus(next);
    startTransition(async () => {
      try {
        await updateOrderStatus(orderId, next);
      } catch (err) {
        if (isNextNavigationSignal(err)) throw err;
        setLocalStatus(prevStatus);
        setError("You don't have permission to set this status.");
      }
    });
  }

  return (
    <div className="space-y-4">
      {!isCancelled && (
        <div className="overflow-x-auto -mx-1 px-1">
          {/* Phones: vertical list of steps; wider screens: horizontal stepper */}
          <div className="flex flex-col sm:flex-row sm:items-center sm:min-w-[640px]">
            {ORDER_STEPS.map((step, i) => {
              const allowed = allowedStatuses.includes(step.key as OrderStatus);
              return (
                <div key={step.key} className="flex flex-col sm:flex-row sm:items-center sm:flex-1 sm:last:flex-none">
                  <button
                    type="button"
                    disabled={pending || !allowed || isComplete}
                    onClick={() => setStatus(step.key as OrderStatus)}
                    className={`flex flex-row sm:flex-col items-center gap-3 sm:gap-1 py-1 sm:py-0 group ${
                      allowed && !isComplete ? "" : "cursor-not-allowed opacity-60"
                    }`}
                    title={
                      isComplete
                        ? "This order is complete and can no longer be changed"
                        : allowed
                          ? `Mark as ${step.label}`
                          : step.key === "ORDER_INVOICED"
                            ? "Set automatically when an invoice is generated"
                            : `${step.label} is handled by another role`
                    }
                  >
                    <div
                      className={`h-8 w-8 rounded-full flex items-center justify-center text-white text-xs transition-colors shrink-0 ${
                        i <= stepIndex ? "bg-brand-green" : allowed ? "bg-gray-200 group-hover:bg-gray-300" : "bg-gray-100"
                      }`}
                    >
                      {i <= stepIndex ? <Check size={15} /> : !allowed ? <Lock size={11} className="text-gray-400" /> : ""}
                    </div>
                    <span className="text-sm sm:text-[10px] text-gray-700 sm:text-gray-500 text-left sm:text-center sm:w-20">{step.label}</span>
                  </button>
                  {i < ORDER_STEPS.length - 1 && (
                    <div className={`ml-[15px] h-3 w-0.5 sm:ml-0 sm:h-0.5 sm:w-auto sm:flex-1 ${i < stepIndex ? "bg-brand-green" : "bg-gray-200"}`} />
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}
      {error && <p className="text-xs text-brand-red">{error}</p>}
      <div className="flex flex-wrap items-center gap-3">
        <p className="text-xs text-gray-400">
          {isComplete ? "This order is complete and can no longer be changed." : "Tap a step to update order status."}
        </p>
        {isCancelled && <span className="text-xs text-brand-red font-semibold ml-auto">This order is cancelled</span>}
        {canCancel && (
          <button
            onClick={() => setStatus("CANCELLED" as OrderStatus)}
            disabled={pending}
            className="text-xs text-brand-red font-medium ml-auto rounded-lg border border-red-200 px-3 py-1.5 hover:bg-red-50"
          >
            Cancel Order
          </button>
        )}
      </div>
    </div>
  );
}

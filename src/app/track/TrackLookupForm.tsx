"use client";

import { useActionState, useState } from "react";
import { CheckCircle2, ChevronDown, Mail, Package, Search, XCircle } from "lucide-react";
import { lookupOrder, type LookupState, type OrderStatusResult } from "./actions";
import { ORDER_STEPS, ORDER_STATUS_LABEL, formatDate } from "@/lib/format";

export function TrackLookupForm({ defaultOrder = "" }: { defaultOrder?: string }) {
  const [state, action, pending] = useActionState<LookupState, FormData>(lookupOrder, null);
  const [withContact, setWithContact] = useState(false);
  const input =
    "w-full border border-gray-300 rounded-md px-3 py-2.5 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-brand-green/30 focus:border-brand-green";

  return (
    <form action={action} className="space-y-4">
      <div>
        <label className="block text-xs font-medium text-gray-600 mb-1" htmlFor="query">
          Order number, phone number or email
        </label>
        <div className="flex gap-2">
          <input
            id="query"
            name="query"
            required
            defaultValue={state?.query ?? defaultOrder}
            placeholder="e.g. 204512, 7771234 or you@example.com"
            className={input}
          />
          <button
            type="submit"
            name="intent"
            value="search"
            disabled={pending}
            className="inline-flex items-center gap-1.5 bg-brand-green hover:bg-brand-green-dark disabled:opacity-60 text-white text-sm font-semibold px-4 rounded-md shrink-0"
          >
            <Search size={15} /> <span className="hidden sm:inline">Track</span>
          </button>
        </div>
      </div>

      {withContact ? (
        <div>
          <label className="block text-xs font-medium text-gray-600 mb-1" htmlFor="contact">
            Email or phone used at checkout
          </label>
          <input id="contact" name="contact" placeholder="Opens the full order page" className={input} />
          <p className="mt-1 text-[11px] text-gray-400">
            With your order number above, this opens the full order: items, payment and slip upload.
          </p>
        </div>
      ) : (
        <button
          type="button"
          onClick={() => setWithContact(true)}
          className="inline-flex items-center gap-1 text-xs font-medium text-brand-green hover:underline"
        >
          <ChevronDown size={14} /> Have your order number and email/phone? Open full details
        </button>
      )}

      {state?.error && <p className="rounded-md bg-red-50 px-3 py-2 text-sm text-brand-red">{state.error}</p>}
      {state?.sent && <p className="rounded-md bg-brand-green/10 px-3 py-2 text-sm text-brand-green">{state.sent}</p>}

      {state?.results && state.results.length > 0 && (
        <div className="space-y-3 pt-1">
          <p className="text-xs text-gray-500">
            {state.results.length === 1 ? "1 order found" : `${state.results.length} orders found`}. For items, payment
            and slip upload, use the private link we email you.
          </p>
          {state.results.map((r) => (
            <OrderStatusCard key={r.id} order={r} pending={pending} />
          ))}
        </div>
      )}
    </form>
  );
}

function OrderStatusCard({ order, pending }: { order: OrderStatusResult; pending: boolean }) {
  const cancelled = order.status === "CANCELLED";
  const current = ORDER_STEPS.findIndex((s) => s.key === order.status);
  const progress = cancelled ? 0 : ((current + 1) / ORDER_STEPS.length) * 100;

  return (
    <div className="rounded-lg border border-gray-200 p-4">
      <div className="flex items-start justify-between gap-2">
        <div>
          <p className="flex items-center gap-1.5 font-semibold text-brand-navy">
            <Package size={15} /> Order #{order.orderNumber}
          </p>
          <p className="text-[11px] text-gray-400">
            Placed {formatDate(new Date(order.createdAt))} · {order.itemCount} item{order.itemCount === 1 ? "" : "s"}
          </p>
        </div>
        <span
          className={`flex items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-semibold whitespace-nowrap ${
            cancelled
              ? "bg-red-50 text-brand-red"
              : order.status === "COMPLETE"
                ? "bg-green-50 text-green-700"
                : "bg-brand-green/10 text-brand-green"
          }`}
        >
          {cancelled ? <XCircle size={12} /> : order.status === "COMPLETE" ? <CheckCircle2 size={12} /> : null}
          {ORDER_STATUS_LABEL[order.status] ?? order.status}
        </span>
      </div>

      {!cancelled && (
        <div className="mt-3">
          <div className="h-1.5 rounded-full bg-gray-100 overflow-hidden">
            <div className="h-full rounded-full bg-brand-green transition-all" style={{ width: `${progress}%` }} />
          </div>
          <p className="mt-1 text-[11px] text-gray-400">
            Step {current + 1} of {ORDER_STEPS.length}
            {current + 1 < ORDER_STEPS.length ? ` · next: ${ORDER_STEPS[current + 1].label}` : ""}
          </p>
        </div>
      )}

      {order.canEmail && (
        <button
          type="submit"
          name="intent"
          value={`email:${order.id}`}
          formNoValidate
          disabled={pending}
          className="mt-3 inline-flex items-center gap-1.5 rounded-md border border-gray-300 px-3 py-1.5 text-xs font-semibold text-gray-700 hover:bg-gray-50 disabled:opacity-60"
        >
          <Mail size={13} /> Email me the full tracking link
        </button>
      )}
    </div>
  );
}

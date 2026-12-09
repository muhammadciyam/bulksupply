"use client";

import { useActionState } from "react";
import { Mail, Search } from "lucide-react";
import { lookupOrder, type LookupState } from "./actions";

export function TrackLookupForm({ defaultOrder = "" }: { defaultOrder?: string }) {
  const [state, action, pending] = useActionState<LookupState, FormData>(lookupOrder, null);
  const input =
    "w-full border border-gray-300 rounded-md px-3 py-2 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-brand-green/30 focus:border-brand-green";
  const label = "block text-xs font-medium text-gray-600 mb-1";

  return (
    <form action={action} className="space-y-4">
      <div>
        <label className={label} htmlFor="order">
          Order number or tracking link
        </label>
        <input id="order" name="order" required defaultValue={defaultOrder} placeholder="e.g. 204512" className={input} />
      </div>
      <div>
        <label className={label} htmlFor="contact">
          Email or phone used at checkout
        </label>
        <input id="contact" name="contact" placeholder="you@example.com or 7771234" className={input} autoComplete="email" />
      </div>

      {state?.error && <p className="rounded-md bg-red-50 px-3 py-2 text-sm text-brand-red">{state.error}</p>}
      {state?.sent && <p className="rounded-md bg-brand-green/10 px-3 py-2 text-sm text-brand-green">{state.sent}</p>}

      <div className="flex flex-wrap gap-2">
        <button
          type="submit"
          name="intent"
          value="view"
          disabled={pending}
          className="inline-flex items-center gap-1.5 bg-brand-green hover:bg-brand-green-dark disabled:opacity-60 text-white text-sm font-semibold px-4 py-2 rounded-md"
        >
          <Search size={15} /> Track order
        </button>
        <button
          type="submit"
          name="intent"
          value="email"
          disabled={pending}
          className="inline-flex items-center gap-1.5 border border-gray-300 text-sm font-semibold text-gray-700 px-4 py-2 rounded-md hover:bg-gray-50 disabled:opacity-60"
        >
          <Mail size={15} /> Email me the link
        </button>
      </div>
    </form>
  );
}

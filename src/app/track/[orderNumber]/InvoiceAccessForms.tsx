"use client";

import { useActionState } from "react";
import { FileText, Phone } from "lucide-react";
import { unlockInvoiceByEmail, unlockInvoicesByPhone, type InvoiceAccessState } from "./invoice-actions";

const input =
  "flex-1 min-w-0 border border-gray-300 rounded-md px-3 py-2 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-brand-green/30 focus:border-brand-green";
const button =
  "inline-flex items-center justify-center gap-1.5 bg-brand-green hover:bg-brand-green-dark disabled:opacity-60 text-white text-sm font-semibold px-4 py-2 rounded-md shrink-0";

function Hidden({ orderNumber, token }: { orderNumber: string; token: string }) {
  return (
    <>
      <input type="hidden" name="orderNumber" value={orderNumber} />
      <input type="hidden" name="token" value={token} />
    </>
  );
}

// Email check -> opens this order's invoice.
export function InvoiceEmailForm({ orderNumber, token }: { orderNumber: string; token: string }) {
  const [state, action, pending] = useActionState<InvoiceAccessState, FormData>(unlockInvoiceByEmail, null);
  return (
    <form action={action} className="space-y-2">
      <Hidden orderNumber={orderNumber} token={token} />
      <label htmlFor="invoice-email" className="block text-xs font-medium text-gray-600">
        Enter the email you used at checkout to download your invoice
      </label>
      <div className="flex flex-col sm:flex-row gap-2">
        <input id="invoice-email" name="email" type="email" required autoComplete="email" placeholder="you@example.com" className={input} />
        <button type="submit" disabled={pending} className={button}>
          <FileText size={15} /> {pending ? "Checking..." : "Get invoice"}
        </button>
      </div>
      {state?.error && <p className="text-xs text-brand-red">{state.error}</p>}
    </form>
  );
}

// Phone check -> lists every invoice for that number on this page.
export function InvoicePhoneForm({ orderNumber, token }: { orderNumber: string; token: string }) {
  const [state, action, pending] = useActionState<InvoiceAccessState, FormData>(unlockInvoicesByPhone, null);
  return (
    <form action={action} className="space-y-2">
      <Hidden orderNumber={orderNumber} token={token} />
      <label htmlFor="invoice-phone" className="block text-xs font-medium text-gray-600">
        Enter your phone number to see all invoices for that number
      </label>
      <div className="flex flex-col sm:flex-row gap-2">
        <input
          id="invoice-phone"
          name="phone"
          type="tel"
          inputMode="tel"
          required
          autoComplete="tel"
          placeholder="e.g. 7771234"
          className={input}
        />
        <button type="submit" disabled={pending} className={button}>
          <Phone size={15} /> {pending ? "Checking..." : "Show invoices"}
        </button>
      </div>
      {state?.error && <p className="text-xs text-brand-red">{state.error}</p>}
    </form>
  );
}

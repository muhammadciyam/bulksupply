"use client";

import { useState } from "react";
import { Landmark, Copy, Check } from "lucide-react";
import { formatMVR } from "@/lib/format";

export type BankDetailsProps = {
  bankName: string | null;
  bankAccountName: string | null;
  bankAccountNumber: string | null;
};

// Where to send the bank transfer, with a one-tap copy of the account number.
export function BankDetailsCard({
  bank,
  amount,
  reference,
}: {
  bank: BankDetailsProps | null;
  amount: number;
  reference?: string;
}) {
  const [copied, setCopied] = useState(false);

  async function copy() {
    if (!bank?.bankAccountNumber) return;
    await navigator.clipboard.writeText(bank.bankAccountNumber).catch(() => {});
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  }

  return (
    <div className="rounded-lg border border-brand-green/30 bg-brand-green/5 p-4 text-sm">
      <div className="flex items-center gap-2 font-semibold text-brand-navy mb-2">
        <Landmark size={16} className="text-brand-green" /> Transfer to
      </div>
      {bank ? (
        <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1">
          {bank.bankName && (
            <>
              <dt className="text-gray-500">Bank</dt>
              <dd className="text-gray-800">{bank.bankName}</dd>
            </>
          )}
          {bank.bankAccountName && (
            <>
              <dt className="text-gray-500">Account name</dt>
              <dd className="text-gray-800">{bank.bankAccountName}</dd>
            </>
          )}
          <dt className="text-gray-500">Account no.</dt>
          <dd className="flex items-center gap-2">
            <span className="font-mono font-semibold text-gray-900">{bank.bankAccountNumber}</span>
            <button
              type="button"
              onClick={copy}
              className="inline-flex items-center gap-1 rounded border border-gray-300 bg-white px-1.5 py-0.5 text-[11px] text-gray-600 hover:text-brand-green"
            >
              {copied ? <Check size={11} /> : <Copy size={11} />} {copied ? "Copied" : "Copy"}
            </button>
          </dd>
        </dl>
      ) : (
        <p className="text-gray-600">Contact us for our bank account details.</p>
      )}
      <div className="mt-3 flex items-center justify-between border-t border-brand-green/20 pt-2">
        <span className="text-gray-500">Amount to pay</span>
        <span className="text-base font-bold text-brand-navy">MVR {formatMVR(amount)}</span>
      </div>
      {reference && (
        <p className="mt-1 text-xs text-gray-500">
          Use <span className="font-semibold text-gray-700">{reference}</span> as the transfer reference.
        </p>
      )}
    </div>
  );
}

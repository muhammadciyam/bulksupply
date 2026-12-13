"use client";

import { useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { FileText, Check, X, Receipt, UploadCloud } from "lucide-react";
import { isNextNavigationSignal } from "@/lib/is-redirect-error";
import { FileChooserInput } from "@/components/FileChooserInput";

type Slip = {
  fileName: string;
  status: "PENDING" | "VERIFIED" | "REJECTED";
  uploadedAt: string;
  verifiedAt: string | null;
  verifiedBy: string | null;
  rejectionReason: string | null;
  method: string; // "BANK_SLIP" | "PAYPAL"
  paidAmount: number | null;
  paidCurrency: string | null;
  paypalCaptureId: string | null;
  refundedAt: string | null;
};

type InvoiceInfo = {
  referenceNo: string;
  amount: number;
  issuedAt: string;
};

const STATUS_BADGE: Record<Slip["status"], string> = {
  PENDING: "bg-amber-100 text-amber-700",
  VERIFIED: "bg-emerald-100 text-emerald-700",
  REJECTED: "bg-red-100 text-red-700",
};

export function PaymentPanel({
  orderId,
  slip,
  invoice,
  canVerify,
  canGenerate,
  onVerify,
  onReject,
  onGenerate,
  onRefund,
}: {
  orderId: string;
  slip: Slip | null;
  invoice: InvoiceInfo | null;
  canVerify: boolean;
  canGenerate: boolean;
  onVerify: (orderId: string) => Promise<void>;
  onReject: (orderId: string, reason: string) => Promise<void>;
  onGenerate: (orderId: string) => Promise<void>;
  onRefund: (orderId: string) => Promise<{ error?: string; ok?: string }>;
}) {
  const router = useRouter();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState("");
  const [showReject, setShowReject] = useState(false);
  const [reason, setReason] = useState("");
  const [uploading, setUploading] = useState(false);
  const [uploadError, setUploadError] = useState("");
  const [fileChooserKey, setFileChooserKey] = useState(0);
  const [refundMsg, setRefundMsg] = useState("");
  const isPaypal = slip?.method === "PAYPAL";
  // A live PayPal payment can't be swapped for an uploaded slip.
  const paypalHolds = isPaypal && !slip?.refundedAt && slip?.status !== "REJECTED";

  function handleRefund() {
    if (!confirm("Refund this PayPal payment in full? The money goes back to the customer.")) return;
    setError("");
    startTransition(async () => {
      const res = await onRefund(orderId);
      if (res.error) setError(res.error);
      else {
        setRefundMsg(res.ok ?? "Refunded.");
        router.refresh();
      }
    });
  }

  function handleVerify() {
    setError("");
    startTransition(async () => {
      try {
        await onVerify(orderId);
      } catch (e) {
        if (isNextNavigationSignal(e)) throw e;
        setError(e instanceof Error ? e.message : "Something went wrong");
      }
    });
  }

  function handleReject() {
    setError("");
    startTransition(async () => {
      try {
        await onReject(orderId, reason);
        setShowReject(false);
        setReason("");
      } catch (e) {
        if (isNextNavigationSignal(e)) throw e;
        setError(e instanceof Error ? e.message : "Something went wrong");
      }
    });
  }

  function handleGenerate() {
    setError("");
    startTransition(async () => {
      try {
        await onGenerate(orderId);
      } catch (e) {
        if (isNextNavigationSignal(e)) throw e;
        setError(e instanceof Error ? e.message : "Something went wrong");
      }
    });
  }

  async function handleStaffUpload() {
    const file = fileInputRef.current?.files?.[0];
    if (!file) {
      setUploadError("Choose a file first");
      return;
    }
    setUploadError("");
    setUploading(true);
    const formData = new FormData();
    formData.append("file", file);
    const res = await fetch(`/api/orders/${orderId}/payment-slip`, {
      method: "POST",
      body: formData,
    });
    setUploading(false);
    if (!res.ok) {
      const data = await res.json().catch(() => ({}));
      setUploadError(data.error ?? "Upload failed");
      return;
    }
    if (fileInputRef.current) fileInputRef.current.value = "";
    setFileChooserKey((k) => k + 1);
    router.refresh();
  }

  return (
    <div className="space-y-6">
      <div>
        <h3 className="text-xs font-semibold text-gray-500 uppercase tracking-wide mb-2">
          Payment Slip
        </h3>
        {!slip ? (
          <p className="text-sm text-gray-400">Customer has not uploaded a payment slip yet.</p>
        ) : (
          <div className="space-y-3">
            <div className="flex items-center gap-3 flex-wrap">
              {isPaypal ? (
                <span className="flex items-center gap-1.5 text-sm font-medium text-[#003087]">
                  <span className="inline-flex h-4 w-4 items-center justify-center rounded-sm bg-[#003087] text-[10px] font-black italic text-white">
                    P
                  </span>
                  Paid with PayPal · {slip.paidCurrency} {slip.paidAmount?.toFixed(2)}
                </span>
              ) : (
                <Link
                  href={`/api/orders/${orderId}/payment-slip/file`}
                  target="_blank"
                  className="flex items-center gap-1.5 text-sm text-brand-green font-medium hover:underline"
                >
                  <FileText size={15} /> {slip.fileName}
                </Link>
              )}
              <span className={`text-[10px] font-bold px-2 py-1 rounded ${STATUS_BADGE[slip.status]}`}>
                {slip.status}
              </span>
            </div>
            {isPaypal && slip.paypalCaptureId && (
              <p className="text-xs text-gray-500">
                PayPal capture ID <span className="font-mono text-gray-700">{slip.paypalCaptureId}</span>
                {slip.refundedAt && <span className="ml-2 font-semibold text-amber-700">Refunded</span>}
              </p>
            )}
            {isPaypal && slip.status === "PENDING" && slip.rejectionReason && (
              <p className="text-xs text-amber-700 bg-amber-50 rounded px-3 py-2">{slip.rejectionReason}</p>
            )}
            {canGenerate && paypalHolds && slip.status === "VERIFIED" && (
              <button
                onClick={handleRefund}
                disabled={pending}
                className="flex items-center gap-1.5 border border-red-200 text-brand-red text-xs font-semibold px-3 py-1.5 rounded hover:bg-red-50 disabled:opacity-60"
              >
                <X size={14} /> {pending ? "Refunding..." : "Refund on PayPal"}
              </button>
            )}
            {refundMsg && <p className="text-xs text-brand-green">{refundMsg}</p>}
            {slip.status === "REJECTED" && slip.rejectionReason && (
              <p className="text-xs text-brand-red bg-red-50 rounded px-3 py-2">
                Rejected: {slip.rejectionReason}
              </p>
            )}
            {slip.status === "VERIFIED" && slip.verifiedBy && (
              <p className="text-xs text-gray-400">
                Verified by {slip.verifiedBy}
                {slip.verifiedAt ? ` on ${new Date(slip.verifiedAt).toLocaleString()}` : ""}
              </p>
            )}
            {canVerify && slip.status === "PENDING" && (
              <div className="space-y-2">
                <div className="flex items-center gap-2">
                  <button
                    onClick={handleVerify}
                    disabled={pending}
                    className="flex items-center gap-1.5 bg-brand-green hover:bg-brand-green-dark text-white text-xs font-semibold px-3 py-1.5 rounded disabled:opacity-60"
                  >
                    <Check size={14} /> {pending ? "Verifying..." : "Verify"}
                  </button>
                  <button
                    onClick={() => setShowReject((v) => !v)}
                    disabled={pending}
                    className="flex items-center gap-1.5 border border-red-200 text-brand-red text-xs font-semibold px-3 py-1.5 rounded hover:bg-red-50 disabled:opacity-60"
                  >
                    <X size={14} /> Reject
                  </button>
                </div>
                {showReject && (
                  <div className="space-y-2">
                    <textarea
                      value={reason}
                      onChange={(e) => setReason(e.target.value)}
                      placeholder="Reason for rejecting (shown to the customer)"
                      rows={2}
                      className="w-full border border-gray-300 rounded px-3 py-2 bg-gray-50 text-sm"
                    />
                    <button
                      onClick={handleReject}
                      disabled={pending || !reason.trim()}
                      className="bg-brand-red hover:bg-red-700 text-white text-xs font-semibold px-3 py-1.5 rounded disabled:opacity-60"
                    >
                      {pending ? "Rejecting..." : "Confirm Rejection"}
                    </button>
                  </div>
                )}
              </div>
            )}
          </div>
        )}

        {canVerify && !invoice && !paypalHolds && (
          <div className="mt-4 pt-4 border-t border-gray-100 space-y-2">
            <p className="text-xs font-medium text-gray-600">
              {slip ? "Replace with your own upload" : "Or upload it yourself"}
            </p>
            <div className="flex items-center gap-2 flex-wrap">
              <FileChooserInput
                key={fileChooserKey}
                ref={fileInputRef}
                accept="image/jpeg,image/png,application/pdf"
              />
              <button
                onClick={handleStaffUpload}
                disabled={uploading}
                className="flex items-center gap-1.5 bg-brand-green hover:bg-brand-green-dark text-white text-xs font-semibold px-3 py-1.5 rounded disabled:opacity-60"
              >
                <UploadCloud size={14} /> {uploading ? "Uploading..." : "Upload Slip"}
              </button>
            </div>
            <p className="text-[11px] text-gray-400">
              JPG, PNG, or PDF — up to 5MB. Uploaded here on the customer&apos;s behalf, it&apos;s marked verified
              immediately.
            </p>
            {uploadError && <p className="text-xs text-brand-red">{uploadError}</p>}
          </div>
        )}
      </div>

      <div>
        <h3 className="text-xs font-semibold text-gray-500 uppercase tracking-wide mb-2">Invoice</h3>
        {invoice ? (
          <div className="text-sm space-y-1">
            <p className="text-gray-800">Reference: {invoice.referenceNo}</p>
            <p className="text-gray-800">Amount: MVR {invoice.amount.toFixed(2)}</p>
            <p className="text-xs text-gray-400">
              Issued {new Date(invoice.issuedAt).toLocaleString()}
            </p>
            <Link
              href={`/account/orders/${orderId}/invoice`}
              target="_blank"
              className="inline-flex items-center gap-1.5 text-brand-green font-semibold text-xs hover:underline mt-1"
            >
              <FileText size={13} /> View &amp; Print Invoice
            </Link>
          </div>
        ) : canGenerate ? (
          <button
            onClick={handleGenerate}
            disabled={pending || slip?.status !== "VERIFIED"}
            title={slip?.status !== "VERIFIED" ? "Payment must be verified first" : undefined}
            className="flex items-center gap-1.5 bg-brand-green hover:bg-brand-green-dark text-white text-sm font-semibold px-4 py-2 rounded disabled:opacity-40 disabled:cursor-not-allowed"
          >
            <Receipt size={15} /> {pending ? "Generating..." : "Generate Invoice"}
          </button>
        ) : (
          <p className="text-sm text-gray-400">No invoice generated yet.</p>
        )}
      </div>

      {error && <p className="text-xs text-brand-red">{error}</p>}
    </div>
  );
}

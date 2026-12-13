"use client";

import { useCallback, useEffect, useMemo, useState, useTransition } from "react";
import Link from "next/link";
import {
  Check,
  ChevronLeft,
  ChevronRight,
  Clock,
  ExternalLink,
  FileText,
  MessageCircle,
  RotateCw,
  Store,
  User,
  X,
  ZoomIn,
  ZoomOut,
} from "lucide-react";
import { verifyPaymentSlip, rejectPaymentSlip } from "../actions";
import { isNextNavigationSignal } from "@/lib/is-redirect-error";
import { formatDate, formatMVR, ORDER_STATUS_LABEL } from "@/lib/format";
import type { SlipRow } from "@/lib/reports";

const STATUS_BADGE: Record<string, string> = {
  PENDING: "bg-amber-100 text-amber-700",
  VERIFIED: "bg-emerald-100 text-emerald-700",
  REJECTED: "bg-red-100 text-red-700",
};

const REJECT_REASONS = [
  "Amount on the slip doesn't match the order total",
  "Slip is blurry or unreadable — please upload a clearer photo",
  "Payment was sent to the wrong account",
  "Transfer not yet received in our account",
  "This slip was already used for another order",
];

function waitingLabel(min: number) {
  if (min < 60) return `${min}m`;
  if (min < 48 * 60) return `${Math.floor(min / 60)}h`;
  return `${Math.floor(min / 1440)}d`;
}

function waitingTone(min: number) {
  if (min >= 24 * 60) return "bg-red-50 text-brand-red";
  if (min >= 4 * 60) return "bg-amber-50 text-amber-700";
  return "bg-gray-100 text-gray-600";
}

function ordinal(n: number) {
  const s = ["th", "st", "nd", "rd"];
  const v = n % 100;
  return n + (s[(v - 20) % 10] || s[v] || s[0]);
}

/** wa.me needs the full international number; local Maldives numbers are 7 digits. */
function whatsappLink(phone: string, text: string) {
  let digits = phone.replace(/\D/g, "");
  if (digits.length === 7) digits = `960${digits}`;
  return `https://wa.me/${digits}?text=${encodeURIComponent(text)}`;
}

function contactMessage(r: SlipRow) {
  if (r.status === "REJECTED")
    return `Hi ${r.customer}, your payment slip for order #${r.orderNumber} could not be accepted${
      r.rejectionReason ? `: ${r.rejectionReason}` : ""
    }. Please upload a new slip on your Orders page. Amount due: MVR ${formatMVR(r.amount)}.`;
  if (r.status === "VERIFIED")
    return `Hi ${r.customer}, we've confirmed your payment of MVR ${formatMVR(r.amount)} for order #${r.orderNumber}. Thank you!`;
  return `Hi ${r.customer}, regarding your payment slip for order #${r.orderNumber} (MVR ${formatMVR(r.amount)}): `;
}

export function SlipReview({ rows, canAct }: { rows: SlipRow[]; canAct: boolean }) {
  const [openId, setOpenId] = useState<string | null>(null);
  const openIndex = rows.findIndex((r) => r.id === openId);
  const open = openIndex >= 0 ? rows[openIndex] : null;

  return (
    <>
      <ul className="divide-y divide-gray-100">
        {rows.map((r) => (
          <li key={r.id}>
            <button
              type="button"
              onClick={() => setOpenId(r.id)}
              className="flex w-full flex-col gap-3 px-4 py-3 text-left hover:bg-gray-50 sm:flex-row sm:items-center"
            >
              <span className="flex h-16 w-16 shrink-0 items-center justify-center overflow-hidden rounded-md border border-gray-200 bg-gray-50">
                {r.paypal ? (
                  <span className="text-lg font-black italic text-[#003087]">P</span>
                ) : r.isImage ? (
                  // Plain <img>: the slip route needs the session cookie, which next/image's optimizer doesn't send.
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={r.fileUrl} alt={r.fileName} loading="lazy" className="h-full w-full object-cover" />
                ) : (
                  <FileText size={22} className="text-gray-400" />
                )}
              </span>

              <span className="min-w-0 flex-1">
                <span className="flex flex-wrap items-center gap-1.5">
                  <span className="font-semibold text-gray-800">#{r.orderNumber}</span>
                  <span className={`rounded px-2 py-0.5 text-[10px] font-bold ${STATUS_BADGE[r.status]}`}>{r.status}</span>
                  <SourceBadge source={r.source} paypal={!!r.paypal} />
                  {r.attempt > 1 && (
                    <span className="rounded bg-purple-50 px-2 py-0.5 text-[10px] font-semibold text-purple-700">
                      {ordinal(r.attempt)} upload
                    </span>
                  )}
                  {r.waitingMinutes != null && (
                    <span
                      className={`inline-flex items-center gap-1 rounded px-2 py-0.5 text-[10px] font-semibold ${waitingTone(r.waitingMinutes)}`}
                    >
                      <Clock size={10} /> waiting {waitingLabel(r.waitingMinutes)}
                    </span>
                  )}
                </span>
                <span className="mt-0.5 block truncate text-sm text-gray-700">
                  {r.account ? `${r.account} · ` : ""}
                  {r.customer}
                </span>
                <span className="block text-[11px] text-gray-400">
                  Uploaded {formatDate(r.uploadedAt)}
                  {r.status === "VERIFIED" && r.verifiedBy && r.source === "customer" && ` · verified by ${r.verifiedBy}`}
                  {r.invoiceRef && ` · Invoice ${r.invoiceRef}`}
                </span>
                {r.status === "REJECTED" && r.rejectionReason && (
                  <span className="mt-1 block rounded bg-red-50 px-2 py-1 text-[11px] text-brand-red">
                    Rejected: {r.rejectionReason}
                  </span>
                )}
              </span>

              <span className="flex shrink-0 items-center justify-between gap-3 sm:flex-col sm:items-end">
                <span className="font-semibold whitespace-nowrap text-gray-800">MVR {formatMVR(r.amount)}</span>
                <span className="rounded-md border border-gray-200 bg-white px-3 py-1 text-[11px] font-semibold text-brand-green">
                  {r.status === "PENDING" && canAct ? "Review" : "View"}
                </span>
              </span>
            </button>
          </li>
        ))}
      </ul>

      {open && (
        <ReviewModal
          key={open.id}
          row={open}
          position={`${openIndex + 1} of ${rows.length}`}
          canAct={canAct}
          prevId={rows[openIndex - 1]?.id ?? null}
          nextId={rows[openIndex + 1]?.id ?? null}
          nextPendingId={rows.slice(openIndex + 1).find((r) => r.status === "PENDING")?.id ?? null}
          onNavigate={setOpenId}
          onClose={() => setOpenId(null)}
        />
      )}
    </>
  );
}

function SourceBadge({ source, paypal }: { source: SlipRow["source"]; paypal?: boolean }) {
  if (paypal) {
    return (
      <span className="inline-flex items-center gap-1 rounded bg-[#003087]/10 px-2 py-0.5 text-[10px] font-semibold text-[#003087]">
        PayPal
      </span>
    );
  }
  return source === "customer" ? (
    <span className="inline-flex items-center gap-1 rounded bg-sky-50 px-2 py-0.5 text-[10px] font-semibold text-sky-700">
      <User size={10} /> Customer upload
    </span>
  ) : (
    <span className="inline-flex items-center gap-1 rounded bg-gray-100 px-2 py-0.5 text-[10px] font-semibold text-gray-600">
      <Store size={10} /> Staff upload
    </span>
  );
}

function ReviewModal({
  row: r,
  position,
  canAct,
  prevId,
  nextId,
  nextPendingId,
  onNavigate,
  onClose,
}: {
  row: SlipRow;
  position: string;
  canAct: boolean;
  prevId: string | null;
  nextId: string | null;
  nextPendingId: string | null;
  onNavigate: (id: string | null) => void;
  onClose: () => void;
}) {
  const [pending, startTransition] = useTransition();
  const [rejecting, setRejecting] = useState(false);
  const [reason, setReason] = useState("");
  const [error, setError] = useState("");
  const [rotation, setRotation] = useState(0);
  const [zoomed, setZoomed] = useState(false);
  const [imgFailed, setImgFailed] = useState(false);

  const isPendingReview = canAct && r.status === "PENDING";

  const onKey = useCallback(
    (e: KeyboardEvent) => {
      if ((e.target as HTMLElement)?.tagName === "TEXTAREA") return;
      if (e.key === "Escape") onClose();
      if (e.key === "ArrowLeft" && prevId) onNavigate(prevId);
      if (e.key === "ArrowRight" && nextId) onNavigate(nextId);
    },
    [onClose, onNavigate, prevId, nextId],
  );

  useEffect(() => {
    document.addEventListener("keydown", onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = prev;
    };
  }, [onKey]);

  function act(fn: () => Promise<void>, goNext: boolean) {
    setError("");
    startTransition(async () => {
      try {
        await fn();
        onNavigate(goNext ? nextPendingId : null);
      } catch (e) {
        if (isNextNavigationSignal(e)) throw e;
        setError(e instanceof Error ? e.message : "Something went wrong");
      }
    });
  }

  const deadline = useMemo(() => (r.paymentDeadline ? formatDate(r.paymentDeadline) : null), [r.paymentDeadline]);
  const trackRecord = r.customerHistory;

  return (
    <div className="fixed inset-0 z-50 flex items-stretch justify-center bg-black/70 sm:p-4" onClick={onClose}>
      <div
        className="flex w-full max-w-6xl flex-col overflow-hidden bg-white shadow-2xl sm:rounded-xl lg:flex-row"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Slip viewer */}
        <div className="relative flex min-h-[45vh] flex-1 flex-col bg-gray-900 lg:min-h-0">
          <div className="flex items-center justify-between gap-2 px-3 py-2 text-white/80">
            <span className="truncate text-xs">{r.fileName}</span>
            <div className="flex items-center gap-1">
              {r.isImage && !imgFailed && (
                <>
                  <IconBtn label="Rotate" onClick={() => setRotation((d) => (d + 90) % 360)}>
                    <RotateCw size={16} />
                  </IconBtn>
                  <IconBtn label={zoomed ? "Fit to screen" : "Zoom in"} onClick={() => setZoomed((z) => !z)}>
                    {zoomed ? <ZoomOut size={16} /> : <ZoomIn size={16} />}
                  </IconBtn>
                </>
              )}
              {!r.paypal && (
                <a
                  href={r.fileUrl}
                  target="_blank"
                  rel="noreferrer"
                  title="Open in new tab"
                  className="flex h-8 w-8 items-center justify-center rounded hover:bg-white/10"
                >
                  <ExternalLink size={16} />
                </a>
              )}
            </div>
          </div>
          <div className={`flex-1 ${zoomed ? "overflow-auto" : "flex items-center justify-center overflow-hidden"} p-3`}>
            {r.paypal ? (
              <div className="space-y-1 rounded-lg bg-white/10 px-6 py-5 text-center text-white">
                <p className="text-2xl font-black italic">PayPal</p>
                <p className="text-lg font-semibold">
                  {r.paypal.currency} {r.paypal.amount?.toFixed(2)}
                </p>
                <p className="text-xs text-white/70">Capture ID {r.paypal.captureId}</p>
                {r.paypal.refunded && <p className="text-xs font-semibold text-amber-300">Refunded</p>}
              </div>
            ) : r.isImage && !imgFailed ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={r.fileUrl}
                alt={`Payment slip for order ${r.orderNumber}`}
                onError={() => setImgFailed(true)}
                onClick={() => setZoomed((z) => !z)}
                style={{ transform: `rotate(${rotation}deg)` }}
                className={`transition-transform ${
                  zoomed ? "max-w-none cursor-zoom-out" : "max-h-full max-w-full cursor-zoom-in object-contain"
                }`}
              />
            ) : r.isPdf ? (
              <iframe src={r.fileUrl} title="Payment slip PDF" className="h-full min-h-[40vh] w-full rounded bg-white" />
            ) : (
              <p className="text-sm text-white/70">
                Preview unavailable.{" "}
                <a href={r.fileUrl} target="_blank" rel="noreferrer" className="underline">
                  Open the file
                </a>
              </p>
            )}
          </div>
          <div className="flex items-center justify-between px-3 py-2 text-xs text-white/70">
            <button
              disabled={!prevId}
              onClick={() => prevId && onNavigate(prevId)}
              className="flex items-center gap-1 rounded px-2 py-1 hover:bg-white/10 disabled:opacity-30"
            >
              <ChevronLeft size={14} /> Prev
            </button>
            <span>{position}</span>
            <button
              disabled={!nextId}
              onClick={() => nextId && onNavigate(nextId)}
              className="flex items-center gap-1 rounded px-2 py-1 hover:bg-white/10 disabled:opacity-30"
            >
              Next <ChevronRight size={14} />
            </button>
          </div>
        </div>

        {/* Details + decision */}
        <div className="flex w-full flex-col lg:w-96">
          <div className="flex items-start justify-between gap-3 border-b border-gray-100 px-5 py-4">
            <div>
              <div className="flex flex-wrap items-center gap-1.5">
                <Link href={`/admin/orders/${r.orderId}`} className="text-lg font-bold text-brand-navy hover:text-brand-green">
                  #{r.orderNumber}
                </Link>
                <span className={`rounded px-2 py-0.5 text-[10px] font-bold ${STATUS_BADGE[r.status]}`}>{r.status}</span>
              </div>
              <p className="text-[11px] text-gray-400">{ORDER_STATUS_LABEL[r.orderStatus]}</p>
            </div>
            <button onClick={onClose} aria-label="Close" className="text-gray-400 hover:text-gray-700">
              <X size={20} />
            </button>
          </div>

          <div className="flex-1 space-y-5 overflow-y-auto px-5 py-4">
            <div className="rounded-lg bg-brand-green/5 p-4 text-center">
              <p className="text-[11px] tracking-wide text-gray-500 uppercase">Amount due — check against the slip</p>
              <p className="text-2xl font-bold text-brand-navy">MVR {formatMVR(r.amount)}</p>
            </div>

            <dl className="space-y-1.5 text-sm">
              <Row label="Customer">
                {r.customer}
                {r.account && <span className="block text-xs text-gray-400">{r.account}</span>}
              </Row>
              <Row label="Phone">{r.phone}</Row>
              <Row label="Uploaded">
                {formatDate(r.uploadedAt)}
                {r.waitingMinutes != null && (
                  <span className="block text-xs text-gray-400">waiting {waitingLabel(r.waitingMinutes)}</span>
                )}
              </Row>
              <Row label="Source">
                <SourceBadge source={r.source} paypal={!!r.paypal} />
                {r.attempt > 1 && <span className="ml-1 text-xs text-purple-700">{ordinal(r.attempt)} upload</span>}
              </Row>
              {deadline && r.status === "PENDING" && <Row label="Pay by">{deadline}</Row>}
              <Row label="History">
                <span className="text-xs">
                  <span className="text-green-700">{trackRecord.verified} verified</span>
                  {" · "}
                  <span className={trackRecord.rejected > 0 ? "text-brand-red" : "text-gray-500"}>
                    {trackRecord.rejected} rejected
                  </span>
                  <span className="text-gray-400"> (this customer)</span>
                </span>
              </Row>
              {r.verifiedBy && (
                <Row label="Verified">
                  <span className="text-xs">
                    {r.verifiedBy}
                    {r.verifiedAt && ` · ${formatDate(r.verifiedAt)}`}
                  </span>
                </Row>
              )}
              {r.invoiceRef && <Row label="Invoice">{r.invoiceRef}</Row>}
            </dl>

            {r.status === "REJECTED" && r.rejectionReason && (
              <p className="rounded bg-red-50 px-3 py-2 text-xs text-brand-red">Rejected: {r.rejectionReason}</p>
            )}

            <details className="rounded-lg border border-gray-100">
              <summary className="cursor-pointer px-3 py-2 text-xs font-semibold text-gray-600">
                Order items ({r.items.length})
              </summary>
              <ul className="divide-y divide-gray-50 px-3 pb-2 text-xs">
                {r.items.map((it, i) => (
                  <li key={i} className="flex justify-between gap-2 py-1.5">
                    <span className="min-w-0 text-gray-700">
                      {it.name}
                      {it.variant && <span className="text-gray-400"> · {it.variant}</span>}
                      <span className="block text-gray-400">
                        {it.qty} × {it.unit}
                      </span>
                    </span>
                    <span className="shrink-0 text-gray-700">{formatMVR(it.amount)}</span>
                  </li>
                ))}
              </ul>
            </details>

            <a
              href={whatsappLink(r.phone, contactMessage(r))}
              target="_blank"
              rel="noreferrer"
              className="flex items-center justify-center gap-1.5 rounded-md border border-gray-200 px-3 py-2 text-xs font-semibold text-gray-700 hover:border-green-600 hover:text-green-700"
            >
              <MessageCircle size={14} /> Message customer on WhatsApp
            </a>
          </div>

          {isPendingReview && (
            <div className="space-y-2 border-t border-gray-100 px-5 py-4">
              {rejecting ? (
                <>
                  <div className="flex flex-wrap gap-1">
                    {REJECT_REASONS.map((txt) => (
                      <button
                        key={txt}
                        type="button"
                        onClick={() => setReason(txt)}
                        className={`rounded-full border px-2 py-0.5 text-[11px] ${
                          reason === txt ? "border-brand-red bg-red-50 text-brand-red" : "border-gray-200 text-gray-600 hover:border-gray-400"
                        }`}
                      >
                        {txt.split(" — ")[0]}
                      </button>
                    ))}
                  </div>
                  <textarea
                    value={reason}
                    onChange={(e) => setReason(e.target.value)}
                    rows={2}
                    autoFocus
                    placeholder="Reason — the customer will see this"
                    className="w-full rounded border border-gray-300 bg-gray-50 px-3 py-2 text-sm"
                  />
                  <div className="flex gap-2">
                    <button
                      onClick={() => act(() => rejectPaymentSlip(r.orderId, reason), true)}
                      disabled={pending || !reason.trim()}
                      className="flex-1 rounded bg-brand-red px-3 py-2 text-sm font-semibold text-white hover:bg-red-700 disabled:opacity-50"
                    >
                      {pending ? "Rejecting..." : "Confirm rejection"}
                    </button>
                    <button
                      onClick={() => setRejecting(false)}
                      disabled={pending}
                      className="rounded border border-gray-200 px-3 py-2 text-sm text-gray-600"
                    >
                      Back
                    </button>
                  </div>
                </>
              ) : (
                <>
                  <div className="flex gap-2">
                    <button
                      onClick={() => act(() => verifyPaymentSlip(r.orderId), Boolean(nextPendingId))}
                      disabled={pending}
                      className="flex flex-1 items-center justify-center gap-1.5 rounded bg-brand-green px-3 py-2 text-sm font-semibold text-white hover:bg-brand-green-dark disabled:opacity-60"
                    >
                      <Check size={16} />
                      {pending ? "Verifying..." : nextPendingId ? "Verify & next" : "Verify payment"}
                    </button>
                    <button
                      onClick={() => setRejecting(true)}
                      disabled={pending}
                      className="flex items-center gap-1.5 rounded border border-red-200 px-3 py-2 text-sm font-semibold text-brand-red hover:bg-red-50 disabled:opacity-60"
                    >
                      <X size={16} /> Reject
                    </button>
                  </div>
                  <p className="text-center text-[10px] text-gray-400">
                    Only verify once the amount has arrived in the bank account. ← → to move between slips.
                  </p>
                </>
              )}
              {error && <p className="text-xs text-brand-red">{error}</p>}
            </div>
          )}

          {r.status === "VERIFIED" && !r.invoiceRef && canAct && (
            <div className="border-t border-gray-100 px-5 py-4">
              <Link
                href={`/admin/orders/${r.orderId}`}
                className="block rounded bg-brand-green px-3 py-2 text-center text-sm font-semibold text-white hover:bg-brand-green-dark"
              >
                Go to order to generate invoice
              </Link>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex gap-3">
      <dt className="w-20 shrink-0 text-xs text-gray-400">{label}</dt>
      <dd className="min-w-0 flex-1 text-gray-800">{children}</dd>
    </div>
  );
}

function IconBtn({ label, onClick, children }: { label: string; onClick: () => void; children: React.ReactNode }) {
  return (
    <button type="button" title={label} aria-label={label} onClick={onClick} className="flex h-8 w-8 items-center justify-center rounded hover:bg-white/10">
      {children}
    </button>
  );
}

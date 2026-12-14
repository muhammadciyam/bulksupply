"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useSession } from "next-auth/react";
import {
  Trash2,
  Minus,
  Plus,
  User,
  Truck,
  Store,
  CreditCard,
  Clock,
  CheckCircle2,
  AlertCircle,
  Copy,
  Check,
} from "lucide-react";
import { Header } from "@/components/Header";
import { AuthModal } from "@/components/AuthModal";
import { FileChooserInput } from "@/components/FileChooserInput";
import { BankDetailsCard, type BankDetailsProps } from "@/components/BankDetailsCard";
import { PayPalPay, usdEstimate, type PaypalPublicConfig } from "@/components/PayPalPay";
import { useCartStore, cartLineKey } from "@/lib/cart-store";
import { CartThumb, useCartImageBackfill } from "@/components/CartThumb";
import { CartGstBreakdown, CartLineGst } from "@/components/CartGst";
import { CartLineDeal, CartLinePrice, useCartPriceSync } from "@/components/CartDeal";
import { formatMVR } from "@/lib/format";

const MAX_SLIP_SIZE = 5 * 1024 * 1024;
const SLIP_TYPES = ["image/jpeg", "image/png", "application/pdf"];

type Placed = {
  orderId: string;
  orderNumber: string;
  trackingUrl: string;
  isGuest: boolean;
  payNow: boolean;
  payWith: PayMethod;
  trackingToken: string;
  total: number;
  emailUpdates: boolean;
  slip: "uploaded" | "failed" | "none";
  slipError?: string;
};

type PayMethod = "bank" | "paypal" | "later";

export function CartCheckout({ bank, paypal }: { bank: BankDetailsProps | null; paypal: PaypalPublicConfig | null }) {
  const { status } = useSession();
  const lines = useCartStore((s) => s.lines);
  useCartImageBackfill();
  useCartPriceSync(true);
  const setQuantity = useCartStore((s) => s.setQuantity);
  const removeLine = useCartStore((s) => s.removeLine);
  const clear = useCartStore((s) => s.clear);
  const activeAccountId = useCartStore((s) => s.activeAccountId);

  const [authMode, setAuthMode] = useState<"login" | "register" | null>(null);
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [email, setEmail] = useState("");
  const [deliveryMethod, setDeliveryMethod] = useState<"delivery" | "pickup">("delivery");
  const [location, setLocation] = useState("");
  const [addressDetails, setAddressDetails] = useState("");
  const [note, setNote] = useState("");
  const [payMethod, setPayMethod] = useState<PayMethod>("bank");
  // Paying now (bank slip or PayPal) skips the confirm step; "later" waits for a quote.
  const payNow = payMethod !== "later";
  const [emailUpdates, setEmailUpdates] = useState(true);
  const slipRef = useRef<HTMLInputElement>(null);

  const [placing, setPlacing] = useState(false);
  const [error, setError] = useState("");
  const [needsLogin, setNeedsLogin] = useState(false);
  const [placed, setPlaced] = useState<Placed | null>(null);

  const total = lines.reduce((sum, l) => sum + l.price * l.quantity, 0);
  const loggedIn = status === "authenticated";

  // Logged-in customers: start from their profile details.
  useEffect(() => {
    if (!loggedIn) return;
    fetch("/api/me")
      .then((r) => (r.ok ? r.json() : null))
      .then((me) => {
        if (!me) return;
        setName((v) => v || me.name || "");
        setPhone((v) => v || me.phone || "");
        setEmail((v) => v || me.email || "");
      })
      .catch(() => {});
  }, [loggedIn]);

  function slipProblem(file: File | undefined): string | null {
    if (!file) return "Please choose your payment slip, or pick \"Pay later\".";
    if (!SLIP_TYPES.includes(file.type)) return "The slip must be a JPG, PNG or PDF file.";
    if (file.size > MAX_SLIP_SIZE) return "The slip must be 5MB or smaller.";
    return null;
  }

  async function uploadSlip(orderId: string, token: string, file: File) {
    const fd = new FormData();
    fd.append("file", file);
    fd.append("token", token);
    const res = await fetch(`/api/orders/${orderId}/payment-slip`, { method: "POST", body: fd });
    if (res.ok) return null;
    const data = await res.json().catch(() => ({}));
    return (data.error as string) ?? "Upload failed";
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    setNeedsLogin(false);

    const file = slipRef.current?.files?.[0];
    if (payMethod === "bank") {
      const problem = slipProblem(file);
      if (problem) {
        setError(problem);
        return;
      }
    }

    setPlacing(true);
    const res = await fetch("/api/checkout", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        lines,
        businessAccountId: loggedIn ? activeAccountId : null,
        customerReference: note,
        payNow,
        emailUpdates,
        contact: { name, phone, email },
        delivery: { method: deliveryMethod, location, addressDetails },
      }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      setPlacing(false);
      setError(data.error ?? "Could not place the order");
      setNeedsLogin(!!data.needsLogin);
      return;
    }

    // The order exists now; a failed slip upload can be retried from the tracking page.
    let slip: Placed["slip"] = "none";
    let slipError: string | undefined;
    if (payMethod === "bank" && file) {
      const err = await uploadSlip(data.orderId, data.trackingToken, file);
      slip = err ? "failed" : "uploaded";
      slipError = err ?? undefined;
    }

    clear();
    setPlacing(false);
    setPlaced({
      orderId: data.orderId,
      orderNumber: data.orderNumber,
      trackingUrl: data.trackingUrl,
      isGuest: data.isGuest,
      payNow,
      payWith: payMethod,
      trackingToken: data.trackingToken,
      total: typeof data.total === "number" ? data.total : total,
      emailUpdates,
      slip,
      slipError,
    });
    window.scrollTo({ top: 0 });
  }

  const input = "w-full border border-gray-300 rounded-md px-3 py-2 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-brand-green/30 focus:border-brand-green";
  const label = "block text-xs font-medium text-gray-600 mb-1";
  const card = "bg-white border border-gray-200 rounded-lg p-4 sm:p-5";

  return (
    <div className="flex flex-col min-h-screen pb-16 md:pb-0">
      <Header />
      <main className="max-w-5xl mx-auto w-full px-4 py-8 flex-1">
        {placed ? (
          <OrderPlaced placed={placed} paypal={paypal} onRegister={() => setAuthMode("register")} />
        ) : (
          <>
            <h1 className="text-xl font-bold text-brand-navy mb-6">{lines.length ? "Checkout" : "Your Cart"}</h1>
            {lines.length === 0 ? (
              <div className="bg-white border border-gray-200 rounded-lg p-10 text-center text-gray-400">
                Your cart is empty.{" "}
                <Link href="/" className="text-brand-green font-medium hover:underline">
                  Continue shopping
                </Link>
              </div>
            ) : (
              <form onSubmit={handleSubmit} className="grid gap-6 lg:grid-cols-[1fr_380px] items-start">
                <div className="space-y-4">
                  {/* Contact */}
                  <section className={card}>
                    <div className="flex items-center justify-between mb-3">
                      <h2 className="flex items-center gap-2 text-sm font-semibold text-gray-800">
                        <User size={16} className="text-brand-green" /> Contact details
                      </h2>
                      {!loggedIn && (
                        <button
                          type="button"
                          onClick={() => setAuthMode("login")}
                          className="text-xs text-brand-green font-medium hover:underline"
                        >
                          Have an account? Log in
                        </button>
                      )}
                    </div>
                    <div className="grid gap-3 sm:grid-cols-2">
                      <div className="sm:col-span-2">
                        <label className={label}>Full name</label>
                        <input required value={name} onChange={(e) => setName(e.target.value)} className={input} autoComplete="name" />
                      </div>
                      <div>
                        <label className={label}>Phone number</label>
                        <input
                          required
                          type="tel"
                          inputMode="tel"
                          value={phone}
                          onChange={(e) => setPhone(e.target.value)}
                          placeholder="e.g. 7771234"
                          className={input}
                          autoComplete="tel"
                        />
                      </div>
                      <div>
                        <label className={label}>Email</label>
                        <input
                          required
                          type="email"
                          value={email}
                          onChange={(e) => setEmail(e.target.value)}
                          className={input}
                          autoComplete="email"
                        />
                      </div>
                    </div>
                    <label className="mt-3 flex items-start gap-2 text-sm text-gray-700 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={emailUpdates}
                        onChange={(e) => setEmailUpdates(e.target.checked)}
                        className="mt-0.5 h-4 w-4 accent-brand-green"
                      />
                      <span>
                        Email me order updates
                        <span className="block text-[11px] text-gray-400">
                          Get your tracking link and a message whenever your order status changes.
                        </span>
                      </span>
                    </label>
                    {!loggedIn && (
                      <p className="mt-2 text-[11px] text-gray-400">
                        No account needed. We&apos;ll use these to contact you about your order.
                      </p>
                    )}
                  </section>

                  {/* Delivery */}
                  <section className={card}>
                    <h2 className="flex items-center gap-2 text-sm font-semibold text-gray-800 mb-3">
                      <Truck size={16} className="text-brand-green" /> Delivery
                    </h2>
                    <div className="grid grid-cols-2 gap-2 mb-3">
                      <Choice
                        checked={deliveryMethod === "delivery"}
                        onSelect={() => setDeliveryMethod("delivery")}
                        icon={<Truck size={16} />}
                        title="Deliver to me"
                      />
                      <Choice
                        checked={deliveryMethod === "pickup"}
                        onSelect={() => setDeliveryMethod("pickup")}
                        icon={<Store size={16} />}
                        title="Pick up"
                      />
                    </div>
                    {deliveryMethod === "delivery" ? (
                      <div className="grid gap-3 sm:grid-cols-2">
                        <div>
                          <label className={label}>Island / area</label>
                          <input
                            required
                            value={location}
                            onChange={(e) => setLocation(e.target.value)}
                            placeholder="e.g. Hulhumale"
                            className={input}
                          />
                        </div>
                        <div>
                          <label className={label}>
                            Address <span className="text-gray-400">(house, road, floor)</span>
                          </label>
                          <input value={addressDetails} onChange={(e) => setAddressDetails(e.target.value)} className={input} />
                        </div>
                      </div>
                    ) : (
                      <p className="text-xs text-gray-500">We&apos;ll contact you when your order is ready to collect.</p>
                    )}
                    <div className="mt-3">
                      <label className={label}>
                        Order note <span className="text-gray-400">(optional)</span>
                      </label>
                      <input
                        value={note}
                        onChange={(e) => setNote(e.target.value)}
                        placeholder="Your PO number or anything we should know"
                        className={input}
                      />
                    </div>
                  </section>

                  {/* Payment */}
                  <section className={card}>
                    <h2 className="flex items-center gap-2 text-sm font-semibold text-gray-800 mb-3">
                      <CreditCard size={16} className="text-brand-green" /> Payment
                    </h2>
                    <div className="grid gap-2 mb-3 sm:grid-cols-3">
                      <Choice
                        checked={payMethod === "bank"}
                        onSelect={() => setPayMethod("bank")}
                        icon={<CreditCard size={16} />}
                        title="Bank transfer now"
                        hint="Upload your transfer slip"
                      />
                      <Choice
                        checked={payMethod === "paypal"}
                        onSelect={() => setPayMethod("paypal")}
                        disabled={!paypal}
                        icon={<PaypalMark />}
                        title="PayPal or card"
                        hint={
                          !paypal
                            ? "Coming soon"
                            : paypal.mode === "api"
                              ? "Pay online, confirmed instantly"
                              : "Pay online, then upload the receipt"
                        }
                      />
                      <Choice
                        checked={payMethod === "later"}
                        onSelect={() => setPayMethod("later")}
                        icon={<Clock size={16} />}
                        title="Pay later"
                        hint="We confirm stock first"
                      />
                    </div>
                    {payMethod === "paypal" && paypal ? (
                      <div className="rounded-md bg-[#ffc439]/15 px-3 py-2.5 text-xs text-gray-700 space-y-1">
                        <p>
                          After you place the order, pay securely with your <strong>PayPal account or any debit / credit card</strong>.
                          {paypal.mode === "api"
                            ? " Your order is confirmed as soon as the payment goes through."
                            : " Then upload a screenshot of the PayPal receipt from your tracking link."}
                        </p>
                        <p className="text-gray-500">
                          About <strong className="text-gray-800">USD {usdEstimate(total, paypal.mvrPerUsd).toFixed(2)}</strong>{" "}
                          (MVR {formatMVR(total)} at {paypal.mvrPerUsd} MVR = 1 USD).
                        </p>
                      </div>
                    ) : payNow ? (
                      <div className="space-y-3">
                        <BankDetailsCard bank={bank} amount={total} />
                        <div>
                          <label className={label}>Payment slip</label>
                          <FileChooserInput ref={slipRef} accept="image/jpeg,image/png,application/pdf" label="Choose slip" />
                          <p className="mt-1 text-[11px] text-gray-400">JPG, PNG or PDF, up to 5MB.</p>
                        </div>
                      </div>
                    ) : (
                      <p className="text-xs text-gray-500">
                        We&apos;ll confirm your order and the final amount. You can then upload your slip
                        from the order tracking link.
                      </p>
                    )}
                  </section>
                </div>

                {/* Summary */}
                <aside className={`${card} lg:sticky lg:top-24 space-y-3`}>
                  <h2 className="text-sm font-semibold text-gray-800">Order summary</h2>
                  <div className="divide-y divide-gray-100 max-h-[45vh] overflow-y-auto -mx-1 px-1">
                    {lines.map((l) => (
                      <div key={cartLineKey(l)} className="flex items-start gap-3 py-3">
                        <CartThumb src={l.imageUrl} alt={l.name} size={52} />
                        <div className="flex-1 min-w-0">
                          <p className="text-sm font-medium text-gray-800 truncate">{l.name}</p>
                          <p className="text-[11px] text-gray-400 truncate">
                            {l.variantLabel ? `${l.variantLabel} · ` : ""}
                            {l.unitLabel} · {l.packSize}
                          </p>
                          <CartLineGst rate={l.gstRate} />
                          <CartLineDeal line={l} />
                          <div className="mt-1.5 flex items-center justify-between">
                            <div className="flex items-center border border-gray-200 rounded-md">
                              <button
                                type="button"
                                onClick={() => setQuantity(l, l.quantity - 1)}
                                className="p-1 text-gray-500 hover:text-brand-green"
                                aria-label="Decrease"
                              >
                                <Minus size={12} />
                              </button>
                              <span className="w-7 text-center text-xs">{l.quantity}</span>
                              <button
                                type="button"
                                onClick={() => setQuantity(l, l.quantity + 1)}
                                disabled={l.maxQty != null && l.quantity >= l.maxQty}
                                title={l.maxQty != null && l.quantity >= l.maxQty ? `Only ${l.maxQty} available` : undefined}
                                className="p-1 text-gray-500 hover:text-brand-green disabled:opacity-30"
                                aria-label="Increase"
                              >
                                <Plus size={12} />
                              </button>
                            </div>
                            <CartLinePrice line={l} />
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => removeLine(l)}
                          className="text-gray-300 hover:text-brand-red"
                          aria-label="Remove"
                        >
                          <Trash2 size={15} />
                        </button>
                      </div>
                    ))}
                  </div>
                  <div className="border-t border-gray-100 pt-3">
                    <CartGstBreakdown lines={lines} />
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-sm text-gray-500">Total</span>
                    <span className="text-lg font-bold text-brand-navy">MVR {formatMVR(total)}</span>
                  </div>
                  <button
                    type="submit"
                    disabled={placing}
                    className="w-full bg-brand-green hover:bg-brand-green-dark text-white font-semibold py-3 rounded-md disabled:opacity-60"
                  >
                    {placing
                      ? "Placing order..."
                      : payMethod === "paypal"
                        ? "Place order & pay"
                        : payNow
                          ? "Place order & send slip"
                          : "Place order"}
                  </button>
                  {error && (
                    <div className="flex items-start gap-2 rounded-md bg-red-50 px-3 py-2 text-xs text-brand-red">
                      <AlertCircle size={14} className="mt-0.5 shrink-0" />
                      <span>
                        {error}{" "}
                        {needsLogin && (
                          <button type="button" onClick={() => setAuthMode("login")} className="font-semibold underline">
                            Log in
                          </button>
                        )}
                      </span>
                    </div>
                  )}
                </aside>
              </form>
            )}
          </>
        )}
      </main>
      {authMode && <AuthModal initialMode={authMode} onClose={() => setAuthMode(null)} />}
    </div>
  );
}

function Choice({
  checked,
  onSelect,
  icon,
  title,
  hint,
  disabled = false,
}: {
  checked: boolean;
  onSelect: () => void;
  icon: React.ReactNode;
  title: string;
  hint?: string;
  disabled?: boolean;
}) {
  return (
    <button
      type="button"
      role="radio"
      aria-checked={checked}
      aria-disabled={disabled}
      disabled={disabled}
      onClick={onSelect}
      className={`flex items-start gap-2 rounded-md border px-3 py-2 text-left transition-colors ${
        disabled
          ? "cursor-not-allowed border-dashed border-gray-200 bg-gray-50 text-gray-400"
          : checked
            ? "border-brand-green bg-brand-green/5 text-brand-green"
            : "border-gray-200 text-gray-600 hover:border-gray-300"
      }`}
    >
      <span className="mt-0.5">{icon}</span>
      <span>
        <span className="block text-sm font-medium">{title}</span>
        {hint && <span className="block text-[11px] text-gray-400">{hint}</span>}
      </span>
    </button>
  );
}

function OrderPlaced({
  placed,
  paypal,
  onRegister,
}: {
  placed: Placed;
  paypal: PaypalPublicConfig | null;
  onRegister: () => void;
}) {
  const [copied, setCopied] = useState(false);
  const [paidOnline, setPaidOnline] = useState(false);
  const fullLink = typeof window !== "undefined" ? `${window.location.origin}${placed.trackingUrl}` : placed.trackingUrl;

  async function copyLink() {
    await navigator.clipboard.writeText(fullLink).catch(() => {});
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  }

  return (
    <div className="max-w-xl mx-auto bg-white border border-gray-200 rounded-lg p-6 sm:p-8 text-center space-y-4">
      <CheckCircle2 size={44} className="mx-auto text-brand-green" />
      <div>
        <p className="text-lg font-bold text-brand-navy">Order #{placed.orderNumber} placed!</p>
        <p className="text-sm text-gray-500 mt-1">
          {placed.payWith === "paypal" && !paidOnline
            ? "One last step: complete your payment below."
            : "Thank you. We've received your order."}
        </p>
      </div>

      {placed.payWith === "paypal" && paypal && (
        <div className="rounded-lg border border-gray-200 p-4 text-left">
          <p className="mb-3 flex items-center gap-2 text-sm font-semibold text-gray-800">
            <PaypalMark /> Pay MVR {formatMVR(placed.total)}
          </p>
          <PayPalPay
            orderId={placed.orderId}
            orderNumber={placed.orderNumber}
            token={placed.trackingToken}
            amountMvr={placed.total}
            config={paypal}
            onPaid={() => setPaidOnline(true)}
          />
          {paypal.mode === "link" ? (
            <a
              href={placed.trackingUrl}
              className="mt-3 inline-block rounded-md bg-brand-green px-4 py-2 text-sm font-semibold text-white hover:bg-brand-green-dark"
            >
              Paid? Upload your PayPal receipt
            </a>
          ) : (
            !paidOnline && (
              <p className="mt-3 text-[11px] text-gray-400">
                Not ready? You can also pay later from your tracking link below before the payment deadline.
              </p>
            )
          )}
        </div>
      )}

      {placed.slip === "uploaded" && (
        <p className="rounded-md bg-amber-50 px-3 py-2 text-sm text-amber-700">
          Your payment slip was received and is awaiting verification.
        </p>
      )}
      {placed.slip === "failed" && (
        <p className="rounded-md bg-red-50 px-3 py-2 text-sm text-brand-red">
          Your order is placed, but the slip didn&apos;t upload ({placed.slipError}). Please upload it again from the
          tracking page below.
        </p>
      )}
      {!placed.payNow && (
        <p className="rounded-md bg-gray-50 px-3 py-2 text-sm text-gray-600">
          We&apos;ll confirm your order and amount, then you can upload your payment slip from the tracking page.
        </p>
      )}

      <div className="rounded-md border border-gray-200 p-3 text-left">
        <p className="text-xs font-medium text-gray-600 mb-1">Your order tracking link. Save it to check status or upload a slip.</p>
        <div className="flex items-center gap-2">
          <code className="flex-1 truncate text-xs text-gray-700">{fullLink}</code>
          <button
            onClick={copyLink}
            className="inline-flex items-center gap-1 rounded border border-gray-300 px-2 py-1 text-xs text-gray-600 hover:text-brand-green"
          >
            {copied ? <Check size={12} /> : <Copy size={12} />} {copied ? "Copied" : "Copy"}
          </button>
        </div>
      </div>

      <p className="text-xs text-gray-500">
        {placed.emailUpdates
          ? "We've emailed you this link and will email you when your order status changes."
          : "Lost the link? Find your order any time on the Track order page with your order number and email or phone."}
      </p>

      <div className="flex flex-wrap justify-center gap-2">
        <Link
          href={placed.trackingUrl}
          className="bg-brand-green hover:bg-brand-green-dark text-white text-sm font-semibold px-4 py-2 rounded-md"
        >
          Track order
        </Link>
        {placed.isGuest ? (
          <button
            onClick={onRegister}
            className="border border-gray-300 text-sm font-semibold text-gray-700 px-4 py-2 rounded-md hover:bg-gray-50"
          >
            Create an account
          </button>
        ) : (
          <Link
            href="/account/orders"
            className="border border-gray-300 text-sm font-semibold text-gray-700 px-4 py-2 rounded-md hover:bg-gray-50"
          >
            My orders
          </Link>
        )}
      </div>
      {placed.isGuest && (
        <p className="text-[11px] text-gray-400">
          Register with the same phone or email to see all your orders in one place.
        </p>
      )}
    </div>
  );
}

// Small PayPal-coloured "P" badge for the payment choice.
function PaypalMark() {
  return (
    <span
      aria-hidden
      className="inline-flex h-4 w-4 items-center justify-center rounded-sm bg-[#003087] text-[10px] font-black italic leading-none text-white"
    >
      P
    </span>
  );
}

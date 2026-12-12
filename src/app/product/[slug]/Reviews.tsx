"use client";

import { useActionState, useState, useTransition } from "react";
import { BadgeCheck, MessageSquareText, Star, Trash2 } from "lucide-react";
import { AuthModal } from "@/components/AuthModal";
import { deleteReview, submitReview, type ReviewState } from "../actions";
import { Stars } from "./ProductDetail";

export type ReviewView = {
  id: string;
  name: string;
  rating: number;
  comment: string | null;
  isVerified: boolean;
  date: string;
  mine: boolean;
};

const FILTERS = ["all", "5", "4", "3", "2", "1"] as const;

export function Reviews({
  productId,
  reviews,
  canReview,
  loggedIn,
  isAdmin,
}: {
  productId: string;
  reviews: ReviewView[];
  canReview: boolean;
  loggedIn: boolean;
  isAdmin: boolean;
}) {
  const [filter, setFilter] = useState<(typeof FILTERS)[number]>("all");
  const [authOpen, setAuthOpen] = useState(false);
  const [, startTransition] = useTransition();
  // Hidden straight away when an admin deletes; the server then sends the fresh list.
  const [deleted, setDeleted] = useState<Set<string>>(new Set());
  const shown = reviews.filter((r) => !deleted.has(r.id));

  const count = shown.length;
  const avg = count ? shown.reduce((s, r) => s + r.rating, 0) / count : 0;
  const byStar = [5, 4, 3, 2, 1].map((n) => ({ n, c: shown.filter((r) => r.rating === n).length }));
  const visible = filter === "all" ? shown : shown.filter((r) => r.rating === Number(filter));
  const mine = shown.find((r) => r.mine);

  function remove(id: string) {
    if (!confirm("Delete this review?")) return;
    setDeleted((d) => new Set(d).add(id));
    startTransition(async () => {
      const res = await deleteReview(id);
      if (res.error) {
        alert(res.error);
        setDeleted((d) => {
          const n = new Set(d);
          n.delete(id);
          return n;
        });
      }
    });
  }

  return (
    <section id="reviews" className="scroll-mt-24 rounded-2xl border border-gray-100 bg-white p-4 sm:p-6">
      <h2 className="flex items-center gap-2 text-lg font-bold text-brand-navy">
        <MessageSquareText size={20} className="text-brand-green" /> Customer reviews
        {count > 0 && <span className="text-sm font-normal text-gray-400">({count})</span>}
      </h2>

      <div className="mt-4 grid gap-6 md:grid-cols-[260px_1fr]">
        {/* Summary */}
        <div>
          <div className="flex items-end gap-3">
            <span className="text-5xl font-extrabold leading-none text-gray-900">{count ? avg.toFixed(1) : "–"}</span>
            <div className="pb-1">
              <Stars value={avg} size={18} />
              <p className="mt-1 text-xs text-gray-500">
                {count ? `Based on ${count} review${count === 1 ? "" : "s"}` : "No reviews yet"}
              </p>
            </div>
          </div>
          <div className="mt-4 space-y-1.5">
            {byStar.map(({ n, c }) => (
              <button
                key={n}
                type="button"
                onClick={() => setFilter(filter === String(n) ? "all" : (String(n) as (typeof FILTERS)[number]))}
                className="flex w-full items-center gap-2 text-xs text-gray-600 hover:text-gray-900"
              >
                <span className="flex w-7 items-center gap-0.5">
                  {n} <Star size={10} className="fill-amber-400 text-amber-400" />
                </span>
                <span className="h-2 flex-1 overflow-hidden rounded-full bg-gray-100">
                  <span
                    className="block h-full rounded-full bg-amber-400"
                    style={{ width: count ? `${(c / count) * 100}%` : "0%" }}
                  />
                </span>
                <span className="w-6 text-right text-gray-400">{c}</span>
              </button>
            ))}
          </div>

          <div className="mt-5">
            {canReview ? (
              <ReviewForm productId={productId} existing={mine} />
            ) : loggedIn ? (
              <p className="rounded-xl bg-gray-50 px-3 py-2 text-xs text-gray-500">Only customer accounts can write reviews.</p>
            ) : (
              <button
                type="button"
                onClick={() => setAuthOpen(true)}
                className="w-full rounded-full border-2 border-brand-green py-2 text-sm font-semibold text-brand-green hover:bg-brand-green/5"
              >
                Log in to write a review
              </button>
            )}
          </div>
        </div>

        {/* List */}
        <div className="min-w-0">
          {count > 0 && (
            <div className="mb-3 flex flex-wrap gap-1.5">
              {FILTERS.map((f) => (
                <button
                  key={f}
                  type="button"
                  onClick={() => setFilter(f)}
                  className={`rounded-full px-3 py-1 text-xs font-medium transition ${
                    filter === f ? "bg-brand-navy text-white" : "bg-gray-100 text-gray-600 hover:bg-gray-200"
                  }`}
                >
                  {f === "all" ? "All" : `${f} ★`}
                </button>
              ))}
            </div>
          )}
          {visible.length === 0 ? (
            <div className="flex h-full min-h-32 flex-col items-center justify-center rounded-xl border border-dashed border-gray-200 py-8 text-center">
              <Star size={28} className="text-gray-200" />
              <p className="mt-2 text-sm font-medium text-gray-600">
                {count ? "No reviews with this rating" : "Be the first to review this product"}
              </p>
            </div>
          ) : (
            <ul className="divide-y divide-gray-100">
              {visible.map((r) => (
                <li key={r.id} className="py-4 first:pt-0">
                  <div className="flex items-start gap-3">
                    <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-brand-green/10 text-sm font-bold text-brand-green">
                      {r.name.charAt(0).toUpperCase()}
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                        <span className="text-sm font-semibold text-gray-800">{r.name}</span>
                        {r.mine && <span className="rounded bg-gray-100 px-1.5 text-[10px] text-gray-500">You</span>}
                        {r.isVerified && (
                          <span className="flex items-center gap-0.5 text-[11px] font-medium text-green-700">
                            <BadgeCheck size={13} /> Verified purchase
                          </span>
                        )}
                        <span className="ml-auto text-[11px] text-gray-400">{r.date}</span>
                      </div>
                      <Stars value={r.rating} size={13} />
                      {r.comment && <p className="mt-1.5 whitespace-pre-line text-sm leading-relaxed text-gray-700">{r.comment}</p>}
                    </div>
                    {isAdmin && (
                      <button
                        type="button"
                        onClick={() => remove(r.id)}
                        aria-label="Delete review"
                        title="Delete review (admin)"
                        className="text-gray-300 hover:text-brand-red"
                      >
                        <Trash2 size={15} />
                      </button>
                    )}
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
      {authOpen && <AuthModal onClose={() => setAuthOpen(false)} />}
    </section>
  );
}

function ReviewForm({ productId, existing }: { productId: string; existing?: ReviewView }) {
  const [state, action, pending] = useActionState<ReviewState, FormData>(submitReview, null);
  const [rating, setRating] = useState(existing?.rating ?? 0);
  const [hover, setHover] = useState(0);
  const labels = ["", "Poor", "Fair", "Good", "Very good", "Excellent"];

  return (
    <form action={action} className="space-y-2 rounded-xl bg-gray-50 p-3">
      <p className="text-sm font-semibold text-gray-800">{existing ? "Update your review" : "Write a review"}</p>
      <input type="hidden" name="productId" value={productId} />
      <input type="hidden" name="rating" value={rating} />
      <div className="flex items-center gap-1" onMouseLeave={() => setHover(0)}>
        {[1, 2, 3, 4, 5].map((n) => (
          <button
            key={n}
            type="button"
            onClick={() => setRating(n)}
            onMouseEnter={() => setHover(n)}
            aria-label={`${n} star${n === 1 ? "" : "s"}`}
            className="p-0.5 transition-transform hover:scale-110"
          >
            <Star size={24} className={(hover || rating) >= n ? "fill-amber-400 text-amber-400" : "text-gray-300"} />
          </button>
        ))}
        <span className="ml-1 text-xs text-gray-500">{labels[hover || rating]}</span>
      </div>
      <textarea
        name="comment"
        defaultValue={existing?.comment ?? ""}
        maxLength={1000}
        rows={3}
        placeholder="What did you like or not like?"
        className="w-full rounded-lg border border-gray-200 bg-white px-3 py-2 text-sm focus:border-brand-green focus:outline-none focus:ring-2 focus:ring-brand-green/20"
      />
      {state?.error && <p className="text-xs text-brand-red">{state.error}</p>}
      {state?.ok && <p className="text-xs text-green-700">{state.ok}</p>}
      <button
        type="submit"
        disabled={pending || rating === 0}
        className="w-full rounded-full bg-brand-green py-2 text-sm font-semibold text-white hover:bg-brand-green-dark disabled:opacity-50"
      >
        {pending ? "Posting..." : existing ? "Update review" : "Post review"}
      </button>
    </form>
  );
}

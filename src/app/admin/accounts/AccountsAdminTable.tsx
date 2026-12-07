"use client";

import { useState, useTransition } from "react";
import { Check, X, RotateCcw } from "lucide-react";
import { updateBusinessAccountStatus } from "../actions";
import { isNextNavigationSignal } from "@/lib/is-redirect-error";
import type { AccountStatus } from "@prisma/client";

type AccountRow = {
  id: string;
  name: string;
  type: string;
  location: string;
  status: string;
  ownerName: string;
  ownerEmail: string;
  ownerPhone: string;
};

const STATUS_STYLE: Record<string, string> = {
  APPROVED: "bg-emerald-100 text-emerald-700",
  PENDING: "bg-amber-100 text-amber-700",
  CLOSED: "bg-gray-100 text-gray-500",
};

export function AccountsAdminTable({ accounts }: { accounts: AccountRow[] }) {
  const [rows, setRows] = useState(accounts);
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState("");

  function setStatus(id: string, status: AccountStatus) {
    const prevRows = rows;
    setError("");
    setRows((prev) => prev.map((r) => (r.id === id ? { ...r, status } : r)));
    startTransition(async () => {
      try {
        await updateBusinessAccountStatus(id, status);
      } catch (err) {
        if (isNextNavigationSignal(err)) throw err;
        setRows(prevRows);
        setError(err instanceof Error ? err.message : "Could not update that account's status");
      }
    });
  }

  const [filter, setFilter] = useState<"" | "PENDING" | "APPROVED" | "CLOSED">("");
  const count = (s: string) => rows.filter((r) => r.status === s).length;
  const visible = filter ? rows.filter((r) => r.status === filter) : rows;

  const badge = (status: string) => (
    <span className={`whitespace-nowrap rounded px-2 py-0.5 text-[10px] font-bold lowercase ${STATUS_STYLE[status] ?? ""}`}>
      {status.toLowerCase()}
    </span>
  );

  // Action buttons; "lg" = bigger touch targets for phones.
  const actions = (a: AccountRow, size: "lg" | "sm") => {
    const base =
      size === "lg"
        ? "flex flex-1 items-center justify-center gap-1.5 rounded-lg border px-3 py-2 text-sm font-medium disabled:opacity-50"
        : "flex items-center gap-1 rounded border px-2 py-1 text-xs font-medium disabled:opacity-50";
    const icon = size === "lg" ? 15 : 13;
    return (
      <>
        {a.status !== "APPROVED" && (
          <button
            type="button"
            disabled={pending}
            onClick={() => setStatus(a.id, "APPROVED" as AccountStatus)}
            className={`${base} border-green-200 text-brand-green hover:bg-green-50`}
          >
            <Check size={icon} /> Approve
          </button>
        )}
        {a.status !== "CLOSED" && (
          <button
            type="button"
            disabled={pending}
            onClick={() => setStatus(a.id, "CLOSED" as AccountStatus)}
            className={`${base} border-red-200 text-brand-red hover:bg-red-50`}
          >
            <X size={icon} /> Close
          </button>
        )}
        {a.status !== "PENDING" && (
          <button
            type="button"
            disabled={pending}
            onClick={() => setStatus(a.id, "PENDING" as AccountStatus)}
            className={`${base} border-gray-200 text-gray-500 hover:bg-gray-50`}
          >
            <RotateCcw size={icon} /> Pending
          </button>
        )}
      </>
    );
  };

  const FILTERS: { value: typeof filter; label: string }[] = [
    { value: "", label: `All (${rows.length})` },
    { value: "PENDING", label: `Pending (${count("PENDING")})` },
    { value: "APPROVED", label: `Approved (${count("APPROVED")})` },
    { value: "CLOSED", label: `Closed (${count("CLOSED")})` },
  ];

  return (
    <div className="space-y-3">
      {/* Status filter: scrolls sideways on very narrow phones */}
      <div className="-mx-1 flex gap-2 overflow-x-auto px-1 pb-1">
        {FILTERS.map((f) => (
          <button
            key={f.value || "all"}
            type="button"
            onClick={() => setFilter(f.value)}
            aria-pressed={filter === f.value}
            className={`shrink-0 rounded-full border px-3 py-1.5 text-xs font-medium ${
              filter === f.value
                ? "border-brand-green bg-brand-green text-white"
                : "border-gray-200 bg-white text-gray-600 hover:border-brand-green"
            }`}
          >
            {f.label}
          </button>
        ))}
      </div>

      {error && <p className="text-sm text-brand-red">{error}</p>}

      {visible.length === 0 && (
        <div className="rounded-lg border border-gray-200 bg-white px-3 py-10 text-center text-sm text-gray-400">
          {rows.length === 0 ? "No customer business accounts yet." : "No accounts with this status."}
        </div>
      )}

      {/* Phones: cards */}
      <ul className="space-y-2 md:hidden">
        {visible.map((a) => (
          <li key={a.id} className="rounded-xl border border-gray-200 bg-white p-3 shadow-sm">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <p className="font-semibold text-gray-800">{a.name}</p>
                <p className="text-xs uppercase text-gray-400">
                  {a.type} · <span className="normal-case">{a.location}</span>
                </p>
              </div>
              {badge(a.status)}
            </div>
            <div className="mt-2 text-sm text-gray-600">
              <p>{a.ownerName}</p>
              <p className="break-all text-xs text-gray-400">
                <a href={`mailto:${a.ownerEmail}`}>{a.ownerEmail}</a> ·{" "}
                <a href={`tel:${a.ownerPhone}`} className="text-brand-green">
                  {a.ownerPhone}
                </a>
              </p>
            </div>
            <div className="mt-3 flex gap-2 border-t border-gray-100 pt-3">{actions(a, "lg")}</div>
          </li>
        ))}
      </ul>

      {/* Tablets and desktops: table */}
      {visible.length > 0 && (
        <div className="hidden overflow-hidden rounded-lg border border-gray-200 bg-white md:block">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-gray-100 text-left text-xs text-gray-400">
                <th className="px-3 py-2.5 font-normal">Business</th>
                <th className="px-3 py-2.5 font-normal">Owner</th>
                <th className="px-3 py-2.5 font-normal">Status</th>
                <th className="px-3 py-2.5 font-normal"></th>
              </tr>
            </thead>
            <tbody>
              {visible.map((a) => (
                <tr key={a.id} className="border-b border-gray-50 hover:bg-gray-50">
                  <td className="px-3 py-2.5">
                    <p className="font-medium text-gray-800">{a.name}</p>
                    <p className="text-xs text-gray-400">
                      <span className="uppercase">{a.type}</span> · {a.location}
                    </p>
                  </td>
                  <td className="px-3 py-2.5 text-gray-600">
                    <p>{a.ownerName}</p>
                    <p className="text-xs text-gray-400">
                      {a.ownerEmail} · {a.ownerPhone}
                    </p>
                  </td>
                  <td className="px-3 py-2.5">{badge(a.status)}</td>
                  <td className="px-3 py-2.5">
                    <div className="flex flex-wrap items-center justify-end gap-2">{actions(a, "sm")}</div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

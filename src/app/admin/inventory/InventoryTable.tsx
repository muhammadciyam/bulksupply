"use client";

import { useState, useTransition } from "react";
import { AlertTriangle, Minus, Plus, Search } from "lucide-react";
import { adjustInventory, setInventoryThreshold, setUnitCostPrice } from "../actions";
import { isNextNavigationSignal } from "@/lib/is-redirect-error";
import { formatMVR } from "@/lib/format";

type Item = {
  id: string;
  productName: string;
  sku: string;
  category: string;
  quantityOnHand: number;
  lowStockThreshold: number;
  unitId: string | null;
  unitLabel: string | null;
  sellingPrice: number | null;
  costPrice: number | null;
};

export function InventoryTable({ items }: { items: Item[] }) {
  const [rows, setRows] = useState(items);
  const [pending, startTransition] = useTransition();
  const [amounts, setAmounts] = useState<Record<string, string>>({});
  const [error, setError] = useState("");
  const [query, setQuery] = useState("");
  const [lowOnly, setLowOnly] = useState(false);

  function applyAdjustment(id: string, change: number) {
    if (change === 0) return;
    const prevRows = rows;
    setError("");
    setRows((prev) =>
      prev.map((r) =>
        r.id === id ? { ...r, quantityOnHand: Math.max(0, r.quantityOnHand + change) } : r
      )
    );
    startTransition(async () => {
      try {
        await adjustInventory(id, change, change > 0 ? "Stock received" : "Stock removed");
      } catch (err) {
        if (isNextNavigationSignal(err)) throw err;
        setRows(prevRows);
        setError(err instanceof Error ? err.message : "Could not save that change");
      }
    });
  }

  function applyThreshold(id: string, threshold: number) {
    const prevRows = rows;
    setError("");
    setRows((prev) => prev.map((r) => (r.id === id ? { ...r, lowStockThreshold: threshold } : r)));
    startTransition(async () => {
      try {
        await setInventoryThreshold(id, threshold);
      } catch (err) {
        if (isNextNavigationSignal(err)) throw err;
        setRows(prevRows);
        setError(err instanceof Error ? err.message : "Could not save that change");
      }
    });
  }

  function applyCostPrice(rowId: string, unitId: string, costPrice: number | null) {
    const prevRows = rows;
    setError("");
    setRows((prev) => prev.map((r) => (r.id === rowId ? { ...r, costPrice } : r)));
    startTransition(async () => {
      try {
        await setUnitCostPrice(unitId, costPrice);
      } catch (err) {
        if (isNextNavigationSignal(err)) throw err;
        setRows(prevRows);
        setError(err instanceof Error ? err.message : "Could not save that change");
      }
    });
  }


  const isLow = (r: Item) => r.quantityOnHand <= r.lowStockThreshold;
  const lowCount = rows.filter(isLow).length;
  const q = query.trim().toLowerCase();
  const visible = rows.filter(
    (r) =>
      (!lowOnly || isLow(r)) &&
      (!q || r.productName.toLowerCase().includes(q) || r.sku.toLowerCase().includes(q) || r.category.toLowerCase().includes(q))
  );

  // Shared controls, sized larger on phones (touch) and compact on desktop.
  // Inputs use text-base on phones so iOS doesn't zoom in on focus.
  const stepper = (r: Item, size: "lg" | "sm") => {
    const btn =
      size === "lg"
        ? "h-10 w-10 flex items-center justify-center rounded-lg border border-gray-200 active:scale-95"
        : "p-1 rounded border border-gray-200";
    return (
      <div className="flex items-center gap-1.5">
        <button
          type="button"
          disabled={pending}
          aria-label={`Remove stock from ${r.productName}`}
          onClick={() => applyAdjustment(r.id, -(Number(amounts[r.id]) || 1))}
          className={`${btn} hover:border-brand-red hover:text-brand-red disabled:opacity-50`}
        >
          <Minus size={size === "lg" ? 18 : 13} />
        </button>
        <input
          type="number"
          inputMode="numeric"
          min={1}
          value={amounts[r.id] ?? ""}
          placeholder="1"
          aria-label="Amount to add or remove per tap"
          title="How many to add or remove per click"
          onChange={(e) => setAmounts((a) => ({ ...a, [r.id]: e.target.value }))}
          className={
            size === "lg"
              ? "h-10 w-16 rounded-lg border border-gray-200 text-center text-base"
              : "w-12 rounded border border-gray-200 px-1 py-1 text-center text-xs"
          }
        />
        <button
          type="button"
          disabled={pending}
          aria-label={`Add stock to ${r.productName}`}
          onClick={() => applyAdjustment(r.id, Number(amounts[r.id]) || 1)}
          className={`${btn} hover:border-brand-green hover:text-brand-green disabled:opacity-50`}
        >
          <Plus size={size === "lg" ? 18 : 13} />
        </button>
      </div>
    );
  };

  const thresholdInput = (r: Item, cls: string) => (
    <input
      type="number"
      inputMode="numeric"
      min={0}
      defaultValue={r.lowStockThreshold}
      aria-label={`Low stock alert level for ${r.productName}`}
      onBlur={(e) => applyThreshold(r.id, Number(e.target.value) || 0)}
      className={cls}
    />
  );

  const costInput = (r: Item, cls: string) =>
    r.unitId ? (
      <input
        type="number"
        inputMode="decimal"
        step="0.01"
        min={0}
        defaultValue={r.costPrice ?? ""}
        placeholder="—"
        aria-label={`Cost price for ${r.productName}`}
        onBlur={(e) => {
          const value = e.target.value.trim();
          applyCostPrice(r.id, r.unitId!, value ? Number(value) : null);
        }}
        className={cls}
      />
    ) : (
      <span className="text-gray-300">-</span>
    );

  const sellPrice = (r: Item) => (
    <>
      {r.sellingPrice != null ? formatMVR(r.sellingPrice) : "-"}
      {r.unitLabel && <span className="text-xs text-gray-400"> / {r.unitLabel}</span>}
    </>
  );

  return (
    <div className="space-y-3">
      {/* Toolbar: stacks on phones, one row on wider screens */}
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
        <div className="relative w-full sm:max-w-xs">
          <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search product, SKU or category"
            className="w-full rounded-lg border border-gray-200 bg-white py-2 pl-9 pr-3 text-base sm:text-sm"
          />
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setLowOnly((v) => !v)}
            aria-pressed={lowOnly}
            className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-2 text-sm font-medium sm:text-xs ${
              lowOnly ? "bg-brand-red text-white border-brand-red" : "bg-white text-brand-red border-red-200 hover:bg-red-50"
            }`}
          >
            <AlertTriangle size={14} />
            Low stock ({lowCount})
          </button>
          <span className="ml-auto text-xs text-gray-400 sm:ml-2">
            {visible.length} of {rows.length}
          </span>
        </div>
      </div>

      {error && <p className="text-sm text-brand-red">{error}</p>}

      {visible.length === 0 && (
        <div className="rounded-lg border border-gray-200 bg-white px-3 py-10 text-center text-sm text-gray-400">
          No products match.
        </div>
      )}

      {/* Phones: one card per product */}
      <ul className="space-y-2 md:hidden">
        {visible.map((r) => {
          const low = isLow(r);
          return (
            <li
              key={r.id}
              className={`rounded-xl border bg-white p-3 shadow-sm ${low ? "border-red-200" : "border-gray-200"}`}
            >
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="font-medium leading-snug text-gray-800">{r.productName}</p>
                  <p className="truncate text-xs text-gray-400">
                    {r.sku} · {r.category}
                  </p>
                </div>
                <div className="shrink-0 text-right">
                  <p className={`text-2xl font-bold leading-none ${low ? "text-brand-red" : "text-gray-800"}`}>
                    {r.quantityOnHand}
                  </p>
                  <p className={`mt-1 text-[10px] font-semibold uppercase ${low ? "text-brand-red" : "text-gray-400"}`}>
                    {low ? "Low stock" : "In stock"}
                  </p>
                </div>
              </div>

              <div className="mt-3">{stepper(r, "lg")}</div>

              <div className="mt-3 grid grid-cols-3 gap-2 border-t border-gray-100 pt-3 text-xs text-gray-500">
                <label className="flex flex-col gap-1">
                  Alert at
                  {thresholdInput(r, "h-9 w-full rounded-lg border border-gray-200 px-2 text-base text-gray-800")}
                </label>
                <div className="flex flex-col gap-1">
                  Sell (MVR)
                  <p className="flex h-9 items-center text-sm text-gray-800">{sellPrice(r)}</p>
                </div>
                <label className="flex flex-col gap-1">
                  Cost (MVR)
                  {costInput(r, "h-9 w-full rounded-lg border border-gray-200 px-2 text-base text-gray-800")}
                </label>
              </div>
            </li>
          );
        })}
      </ul>

      {/* Tablets and desktops: compact table */}
      {visible.length > 0 && (
        <div className="hidden overflow-hidden rounded-lg border border-gray-200 bg-white md:block">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-gray-100 text-left text-xs text-gray-400">
                <th className="px-3 py-2.5 font-normal">Product</th>
                <th className="px-3 py-2.5 font-normal">Stock</th>
                <th className="px-3 py-2.5 font-normal" title="Show LOW when stock is at or below this number">
                  Alert at
                </th>
                <th className="px-3 py-2.5 font-normal">Sell / Cost (MVR)</th>
              </tr>
            </thead>
            <tbody>
              {visible.map((r) => {
                const low = isLow(r);
                return (
                  <tr key={r.id} className={`border-b border-gray-50 hover:bg-gray-50 ${low ? "bg-red-50/40" : ""}`}>
                    <td className="px-3 py-2.5">
                      <p className="font-medium leading-snug text-gray-800">{r.productName}</p>
                      <p className="text-xs text-gray-400">
                        {r.sku} · {r.category}
                      </p>
                    </td>
                    <td className="px-3 py-2.5">
                      <div className="flex items-center gap-2">
                        <span className={`w-8 text-right font-semibold ${low ? "text-brand-red" : "text-gray-800"}`}>
                          {r.quantityOnHand}
                        </span>
                        {stepper(r, "sm")}
                      </div>
                      {low && <p className="mt-0.5 text-[10px] font-semibold text-brand-red">LOW STOCK</p>}
                    </td>
                    <td className="px-3 py-2.5">
                      {thresholdInput(r, "w-14 rounded border border-gray-200 px-1.5 py-1 text-xs")}
                    </td>
                    <td className="px-3 py-2.5">
                      <p className="whitespace-nowrap text-gray-700">{sellPrice(r)}</p>
                      <label className="mt-1 flex items-center gap-1 text-xs text-gray-400">
                        Cost
                        {costInput(r, "w-20 rounded border border-gray-200 px-1.5 py-0.5 text-xs text-gray-700")}
                      </label>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

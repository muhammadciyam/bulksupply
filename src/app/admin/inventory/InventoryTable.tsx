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

  const lowCount = rows.filter((r) => r.quantityOnHand <= r.lowStockThreshold).length;
  const q = query.trim().toLowerCase();
  const visible = rows.filter(
    (r) =>
      (!lowOnly || r.quantityOnHand <= r.lowStockThreshold) &&
      (!q || r.productName.toLowerCase().includes(q) || r.sku.toLowerCase().includes(q) || r.category.toLowerCase().includes(q))
  );

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <div className="relative flex-1 min-w-[180px] max-w-xs">
          <Search size={14} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-gray-400" />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search product, SKU or category"
            className="w-full border border-gray-200 rounded-md pl-8 pr-2 py-1.5 text-sm bg-white"
          />
        </div>
        <button
          type="button"
          onClick={() => setLowOnly((v) => !v)}
          className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium border ${
            lowOnly ? "bg-brand-red text-white border-brand-red" : "bg-white text-brand-red border-red-200 hover:bg-red-50"
          }`}
        >
          <AlertTriangle size={13} />
          Low stock only ({lowCount})
        </button>
        <span className="ml-auto text-xs text-gray-400">
          {visible.length} of {rows.length} products
        </span>
      </div>

      {error && <p className="text-sm text-brand-red">{error}</p>}

      <div className="bg-white border border-gray-200 rounded-lg overflow-x-auto">
        <table className="w-full text-sm min-w-[600px]">
          <thead>
            <tr className="text-left text-gray-400 text-xs border-b border-gray-100">
              <th className="font-normal px-3 py-2.5">Product</th>
              <th className="font-normal px-3 py-2.5">Stock</th>
              <th className="font-normal px-3 py-2.5" title="Show LOW when stock is at or below this number">
                Alert at
              </th>
              <th className="font-normal px-3 py-2.5">Sell / Cost (MVR)</th>
            </tr>
          </thead>
          <tbody>
            {visible.map((r) => {
              const low = r.quantityOnHand <= r.lowStockThreshold;
              return (
                <tr key={r.id} className={`border-b border-gray-50 hover:bg-gray-50 ${low ? "bg-red-50/40" : ""}`}>
                  <td className="px-3 py-2.5">
                    <p className="font-medium text-gray-800 leading-snug">{r.productName}</p>
                    <p className="text-xs text-gray-400">
                      {r.sku} · {r.category}
                    </p>
                  </td>
                  <td className="px-3 py-2.5">
                    <div className="flex items-center gap-1.5">
                      <button
                        disabled={pending}
                        aria-label="Remove stock"
                        onClick={() => applyAdjustment(r.id, -(Number(amounts[r.id]) || 1))}
                        className="p-1 border border-gray-200 rounded hover:border-brand-red hover:text-brand-red"
                      >
                        <Minus size={13} />
                      </button>
                      <span
                        className={`w-9 text-center font-semibold ${low ? "text-brand-red" : "text-gray-800"}`}
                        title={low ? "Low stock" : undefined}
                      >
                        {r.quantityOnHand}
                      </span>
                      <button
                        disabled={pending}
                        aria-label="Add stock"
                        onClick={() => applyAdjustment(r.id, Number(amounts[r.id]) || 1)}
                        className="p-1 border border-gray-200 rounded hover:border-brand-green hover:text-brand-green"
                      >
                        <Plus size={13} />
                      </button>
                      <input
                        type="number"
                        min={1}
                        value={amounts[r.id] ?? ""}
                        placeholder="×1"
                        title="How many to add or remove per click"
                        onChange={(e) => setAmounts((a) => ({ ...a, [r.id]: e.target.value }))}
                        className="w-12 border border-gray-200 rounded px-1 py-1 text-xs text-center"
                      />
                    </div>
                    {low && <p className="mt-0.5 text-[10px] font-semibold text-brand-red">LOW STOCK</p>}
                  </td>
                  <td className="px-3 py-2.5">
                    <input
                      type="number"
                      defaultValue={r.lowStockThreshold}
                      onBlur={(e) => applyThreshold(r.id, Number(e.target.value) || 0)}
                      className="w-14 border border-gray-200 rounded px-1.5 py-1 text-xs"
                    />
                  </td>
                  <td className="px-3 py-2.5">
                    <p className="text-gray-700 whitespace-nowrap">
                      {r.sellingPrice != null ? formatMVR(r.sellingPrice) : "-"}
                      {r.unitLabel && <span className="text-xs text-gray-400"> / {r.unitLabel}</span>}
                    </p>
                    {r.unitId ? (
                      <label className="mt-1 flex items-center gap-1 text-xs text-gray-400">
                        Cost
                        <input
                          type="number"
                          step="0.01"
                          min={0}
                          defaultValue={r.costPrice ?? ""}
                          placeholder="—"
                          onBlur={(e) => {
                            const value = e.target.value.trim();
                            applyCostPrice(r.id, r.unitId!, value ? Number(value) : null);
                          }}
                          className="w-20 border border-gray-200 rounded px-1.5 py-0.5 text-xs text-gray-700"
                        />
                      </label>
                    ) : null}
                  </td>
                </tr>
              );
            })}
            {visible.length === 0 && (
              <tr>
                <td colSpan={4} className="px-3 py-8 text-center text-sm text-gray-400">
                  No products match.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}

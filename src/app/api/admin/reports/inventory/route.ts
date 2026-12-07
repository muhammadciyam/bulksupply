import { auth } from "@/auth";
import { canManageCatalog } from "@/lib/roles";
import { VELOCITY_DAYS, csvResponse, getInventoryReport, toCsv, toDateInput } from "@/lib/reports";

export async function GET() {
  const session = await auth();
  if (!canManageCatalog(session?.user?.role)) return Response.json({ error: "Forbidden" }, { status: 403 });

  const r = await getInventoryReport();
  const fmt = (n: number | null) => (n == null ? null : n.toFixed(2));

  const csv = toCsv(
    [
      "SKU",
      "Product",
      "Category",
      "Unit",
      "On hand",
      "Low-stock threshold",
      "Unit cost",
      "Unit price",
      "Cost value",
      "Retail value",
      `Sold (${VELOCITY_DAYS}d)`,
      "Days of cover",
      "Suggested reorder",
      "Status",
    ],
    r.rows.map((x) => [
      x.sku,
      x.name,
      x.category,
      x.unitLabel,
      x.qty,
      x.threshold,
      fmt(x.unitCost),
      fmt(x.unitPrice),
      fmt(x.costValue),
      fmt(x.retailValue),
      x.sold30,
      x.daysOfCover == null ? null : Math.floor(x.daysOfCover),
      x.reorderQty,
      x.health,
    ]),
  );
  return csvResponse(`inventory-${toDateInput(new Date())}.csv`, csv);
}

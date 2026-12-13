import type { PaymentSlipStatus, Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";

// ---------------------------------------------------------------------------
// Date ranges
// ---------------------------------------------------------------------------

export const RANGE_PRESETS = [
  { key: "today", label: "Today" },
  { key: "7d", label: "Last 7 days" },
  { key: "30d", label: "Last 30 days" },
  { key: "month", label: "This month" },
  { key: "lastmonth", label: "Last month" },
  { key: "year", label: "This year" },
] as const;

export type RangeKey = (typeof RANGE_PRESETS)[number]["key"] | "custom" | "all";

export type ReportRange = {
  key: RangeKey;
  label: string;
  start: Date | null; // null = since the beginning
  end: Date; // exclusive
};

const DATE_ONLY = /^\d{4}-\d{2}-\d{2}$/;

function startOfDay(d: Date) {
  const x = new Date(d);
  x.setHours(0, 0, 0, 0);
  return x;
}

function addDays(d: Date, n: number) {
  const x = new Date(d);
  x.setDate(x.getDate() + n);
  return x;
}

export function toDateInput(d: Date) {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

/** Resolves ?range=&from=&to= search params into a concrete [start, end) window. */
export function resolveRange(
  params: { range?: string; from?: string; to?: string },
  fallback: RangeKey = "30d",
): ReportRange {
  const today = startOfDay(new Date());
  const tomorrow = addDays(today, 1);

  if (params.from && params.to && DATE_ONLY.test(params.from) && DATE_ONLY.test(params.to)) {
    const start = new Date(`${params.from}T00:00:00`);
    const end = addDays(new Date(`${params.to}T00:00:00`), 1);
    if (start < end) return { key: "custom", label: `${params.from} to ${params.to}`, start, end };
  }

  const key = (params.range ?? fallback) as RangeKey;
  switch (key) {
    case "all":
      return { key, label: "All time", start: null, end: tomorrow };
    case "today":
      return { key, label: "Today", start: today, end: tomorrow };
    case "7d":
      return { key, label: "Last 7 days", start: addDays(today, -6), end: tomorrow };
    case "month":
      return { key, label: "This month", start: new Date(today.getFullYear(), today.getMonth(), 1), end: tomorrow };
    case "lastmonth": {
      const start = new Date(today.getFullYear(), today.getMonth() - 1, 1);
      const end = new Date(today.getFullYear(), today.getMonth(), 1);
      return { key, label: "Last month", start, end };
    }
    case "year":
      return { key, label: "This year", start: new Date(today.getFullYear(), 0, 1), end: tomorrow };
    case "30d":
    default:
      return { key: "30d", label: "Last 30 days", start: addDays(today, -29), end: tomorrow };
  }
}

function dateFilter(range: ReportRange): Prisma.DateTimeFilter {
  return range.start ? { gte: range.start, lt: range.end } : { lt: range.end };
}

// ---------------------------------------------------------------------------
// Sales report
// ---------------------------------------------------------------------------

export type SalesReport = Awaited<ReturnType<typeof getSalesReport>>;

export async function getSalesReport(range: ReportRange) {
  const orders = await prisma.order.findMany({
    where: { createdAt: dateFilter(range) },
    orderBy: { createdAt: "asc" },
    include: {
      user: true,
      businessAccount: true,
      invoice: true,
      paymentSlip: true,
      items: { include: { product: { include: { category: true, units: true } } } },
    },
  });

  const live = orders.filter((o) => o.status !== "CANCELLED");
  const cancelled = orders.filter((o) => o.status === "CANCELLED");
  const orderTotal = (o: (typeof orders)[number]) => o.items.reduce((s, it) => s + it.amount, 0);

  let revenue = 0;
  let unitsSold = 0;
  let costedRevenue = 0; // revenue of lines whose cost price is known
  let cost = 0;

  const products = new Map<string, { name: string; sku: string; qty: number; revenue: number; profit: number | null }>();
  const categories = new Map<string, { name: string; revenue: number; qty: number }>();
  const customers = new Map<string, { name: string; sub: string | null; orders: number; revenue: number }>();

  for (const o of live) {
    const total = orderTotal(o);
    const custKey = o.businessAccountId ?? `u:${o.userId}`;
    const cust = customers.get(custKey) ?? {
      name: o.businessAccount?.name ?? `${o.user.firstName} ${o.user.lastName}`,
      sub: o.businessAccount ? `${o.user.firstName} ${o.user.lastName}` : null,
      orders: 0,
      revenue: 0,
    };
    cust.orders += 1;
    cust.revenue += total;
    customers.set(custKey, cust);

    for (const it of o.items) {
      revenue += it.amount;
      unitsSold += it.quantity;

      const unit = it.product.units.find((u) => u.label === it.unitLabel);
      const lineCost = unit?.costPrice != null ? unit.costPrice * it.quantity : null;
      if (lineCost != null) {
        cost += lineCost;
        costedRevenue += it.amount;
      }

      const p = products.get(it.productId) ?? { name: it.product.name, sku: it.product.sku, qty: 0, revenue: 0, profit: 0 };
      p.qty += it.quantity;
      p.revenue += it.amount;
      p.profit = lineCost != null && p.profit != null ? p.profit + (it.amount - lineCost) : null;
      products.set(it.productId, p);

      const c = categories.get(it.product.categoryId) ?? { name: it.product.category.name, revenue: 0, qty: 0 };
      c.revenue += it.amount;
      c.qty += it.quantity;
      categories.set(it.product.categoryId, c);
    }
  }

  const invoiced = live.reduce((s, o) => s + (o.invoice?.amount ?? 0), 0);
  const collected = live.filter((o) => o.paymentSlip?.status === "VERIFIED").reduce((s, o) => s + orderTotal(o), 0);
  const grossProfit = costedRevenue - cost;

  // Revenue over time — daily buckets, or monthly once the window is long.
  const firstDay = range.start ?? (orders[0] ? startOfDay(orders[0].createdAt) : startOfDay(new Date()));
  const spanDays = Math.round((range.end.getTime() - firstDay.getTime()) / 86_400_000);
  const monthly = spanDays > 62;
  const buckets: { key: string; label: string; revenue: number; orders: number }[] = [];
  const bucketIndex = new Map<string, number>();
  const bucketKey = (d: Date) => (monthly ? `${d.getFullYear()}-${d.getMonth()}` : toDateInput(d));
  for (
    let d = monthly ? new Date(firstDay.getFullYear(), firstDay.getMonth(), 1) : new Date(firstDay);
    d < range.end;
    d = monthly ? new Date(d.getFullYear(), d.getMonth() + 1, 1) : addDays(d, 1)
  ) {
    const key = bucketKey(d);
    bucketIndex.set(key, buckets.length);
    buckets.push({
      key,
      label: monthly
        ? d.toLocaleDateString("en-GB", { month: "short", year: "2-digit" })
        : d.toLocaleDateString("en-GB", { day: "numeric", month: "short" }),
      revenue: 0,
      orders: 0,
    });
  }
  for (const o of live) {
    const i = bucketIndex.get(bucketKey(o.createdAt));
    if (i == null) continue;
    buckets[i].revenue += orderTotal(o);
    buckets[i].orders += 1;
  }

  // Previous period of equal length, for the trend indicator.
  let previousRevenue: number | null = null;
  if (range.start) {
    const len = range.end.getTime() - range.start.getTime();
    const prevStart = new Date(range.start.getTime() - len);
    const agg = await prisma.orderItem.aggregate({
      _sum: { amount: true },
      where: { order: { createdAt: { gte: prevStart, lt: range.start }, status: { not: "CANCELLED" } } },
    });
    previousRevenue = agg._sum.amount ?? 0;
  }

  const statusCounts = new Map<string, number>();
  for (const o of orders) statusCounts.set(o.status, (statusCounts.get(o.status) ?? 0) + 1);

  return {
    range,
    revenue,
    previousRevenue,
    orderCount: live.length,
    avgOrderValue: live.length ? revenue / live.length : 0,
    unitsSold,
    grossProfit,
    marginPct: costedRevenue > 0 ? (grossProfit / costedRevenue) * 100 : null,
    costCoveragePct: revenue > 0 ? (costedRevenue / revenue) * 100 : 100,
    invoiced,
    collected,
    cancelledCount: cancelled.length,
    cancelledValue: cancelled.reduce((s, o) => s + orderTotal(o), 0),
    buckets,
    monthly,
    statusCounts: [...statusCounts.entries()].map(([status, count]) => ({ status, count })),
    topProducts: [...products.values()].sort((a, b) => b.revenue - a.revenue),
    categories: [...categories.values()].sort((a, b) => b.revenue - a.revenue),
    topCustomers: [...customers.values()].sort((a, b) => b.revenue - a.revenue),
    orders: orders.map((o) => ({
      id: o.id,
      orderNumber: o.orderNumber,
      createdAt: o.createdAt,
      customer: `${o.user.firstName} ${o.user.lastName}`,
      account: o.businessAccount?.name ?? null,
      status: o.status,
      items: o.items.length,
      total: orderTotal(o),
      invoiceRef: o.invoice?.referenceNo ?? null,
      slipStatus: o.paymentSlip?.status ?? null,
    })),
  };
}

// ---------------------------------------------------------------------------
// Inventory report
// ---------------------------------------------------------------------------

export const VELOCITY_DAYS = 30;
export const COVER_TARGET_DAYS = 30;

export type StockHealth = "OUT" | "LOW" | "DEAD" | "OK";

export type InventoryReport = Awaited<ReturnType<typeof getInventoryReport>>;

export async function getInventoryReport() {
  const since = addDays(startOfDay(new Date()), -(VELOCITY_DAYS - 1));

  const [items, sold, adjustments, purchases] = await Promise.all([
    prisma.inventoryItem.findMany({
      include: { product: { include: { category: true, units: true } } },
      orderBy: { product: { name: "asc" } },
    }),
    prisma.orderItem.groupBy({
      by: ["productId"],
      _sum: { quantity: true, amount: true },
      where: { order: { createdAt: { gte: since }, status: { not: "CANCELLED" } } },
    }),
    prisma.inventoryAdjustment.findMany({
      orderBy: { createdAt: "desc" },
      take: 15,
      include: { inventoryItem: { include: { product: true } } },
    }),
    prisma.purchaseInvoice.aggregate({
      _sum: { totalAmount: true },
      _count: true,
      where: { status: "APPROVED", approvedAt: { gte: since } },
    }),
  ]);

  const soldMap = new Map(sold.map((s) => [s.productId, s._sum]));

  const rows = items.map((i) => {
    const unit = i.product.units.find((u) => u.isDefault) ?? i.product.units[0];
    const qty = i.quantityOnHand;
    const unitCost = unit?.costPrice ?? null;
    const unitPrice = unit?.price ?? null;
    const sold30 = soldMap.get(i.productId)?.quantity ?? 0;
    const revenue30 = soldMap.get(i.productId)?.amount ?? 0;
    const dailyRate = sold30 / VELOCITY_DAYS;
    const daysOfCover = dailyRate > 0 ? qty / dailyRate : null;
    const reorderQty = Math.max(0, Math.ceil(dailyRate * COVER_TARGET_DAYS - qty));

    let health: StockHealth = "OK";
    if (qty <= 0) health = "OUT";
    else if (qty <= i.lowStockThreshold) health = "LOW";
    else if (sold30 === 0) health = "DEAD";

    return {
      id: i.id,
      productId: i.productId,
      name: i.product.name,
      sku: i.product.sku,
      category: i.product.category.name,
      unitLabel: unit?.label ?? null,
      qty,
      threshold: i.lowStockThreshold,
      unitCost,
      unitPrice,
      costValue: unitCost != null ? unitCost * qty : null,
      retailValue: unitPrice != null ? unitPrice * qty : null,
      sold30,
      revenue30,
      daysOfCover,
      reorderQty: health === "OUT" || health === "LOW" ? Math.max(reorderQty, i.lowStockThreshold - qty + 1) : reorderQty,
      health,
      updatedAt: i.updatedAt,
    };
  });

  const sum = (f: (r: (typeof rows)[number]) => number | null) => rows.reduce((s, r) => s + (f(r) ?? 0), 0);
  const costValue = sum((r) => r.costValue);
  const retailValue = sum((r) => r.retailValue);

  const catMap = new Map<string, { name: string; skus: number; qty: number; costValue: number; retailValue: number }>();
  for (const r of rows) {
    const c = catMap.get(r.category) ?? { name: r.category, skus: 0, qty: 0, costValue: 0, retailValue: 0 };
    c.skus += 1;
    c.qty += r.qty;
    c.costValue += r.costValue ?? 0;
    c.retailValue += r.retailValue ?? 0;
    catMap.set(r.category, c);
  }

  return {
    rows,
    totals: {
      skus: rows.length,
      units: sum((r) => r.qty),
      costValue,
      retailValue,
      potentialProfit: retailValue - costValue,
      missingCost: rows.filter((r) => r.unitCost == null && r.qty > 0).length,
      out: rows.filter((r) => r.health === "OUT").length,
      low: rows.filter((r) => r.health === "LOW").length,
      dead: rows.filter((r) => r.health === "DEAD").length,
      deadValue: rows.filter((r) => r.health === "DEAD").reduce((s, r) => s + (r.costValue ?? 0), 0),
      purchased30: purchases._sum.totalAmount ?? 0,
      purchaseCount30: purchases._count,
    },
    categories: [...catMap.values()].sort((a, b) => b.costValue - a.costValue),
    adjustments: adjustments.map((a) => ({
      id: a.id,
      product: a.inventoryItem.product.name,
      change: a.change,
      reason: a.reason,
      createdAt: a.createdAt,
    })),
  };
}

// ---------------------------------------------------------------------------
// Payment slips
// ---------------------------------------------------------------------------

export const SLIP_STATUSES: PaymentSlipStatus[] = ["PENDING", "VERIFIED", "REJECTED"];

export type SlipSource = "customer" | "staff";

/**
 * A staff upload is verified in the same write that stores it, so its
 * verifiedAt equals uploadedAt to the millisecond. Anything else came from
 * the customer's own account.
 */
function slipSource(s: { uploadedAt: Date; verifiedAt: Date | null }): SlipSource {
  return s.verifiedAt && s.verifiedAt.getTime() === s.uploadedAt.getTime() ? "staff" : "customer";
}

export type SlipRow = Awaited<ReturnType<typeof getPaymentSlips>>["rows"][number];

export async function getPaymentSlips(opts: { status?: string; q?: string; source?: string; range: ReportRange }) {
  // No status param = the review queue (pending). "all" shows everything.
  const statusParam = opts.status ?? "PENDING";
  const status = SLIP_STATUSES.includes(statusParam as PaymentSlipStatus) ? (statusParam as PaymentSlipStatus) : null;
  const source: SlipSource | null = opts.source === "customer" || opts.source === "staff" ? opts.source : null;
  const q = opts.q?.trim();

  const where: Prisma.PaymentSlipWhereInput = {
    uploadedAt: dateFilter(opts.range),
    ...(q
      ? {
          order: {
            OR: [
              { orderNumber: { contains: q, mode: "insensitive" } },
              { user: { firstName: { contains: q, mode: "insensitive" } } },
              { user: { lastName: { contains: q, mode: "insensitive" } } },
              { user: { phone: { contains: q } } },
              { businessAccount: { name: { contains: q, mode: "insensitive" } } },
            ],
          },
        }
      : {}),
  };

  const slips = await prisma.paymentSlip.findMany({
    where,
    orderBy: { uploadedAt: "desc" },
    include: {
      order: {
        include: {
          user: true,
          businessAccount: true,
          invoice: true,
          items: { include: { product: { select: { name: true } } } },
        },
      },
    },
  });

  const orderIds = slips.map((s) => s.orderId);
  const userIds = [...new Set(slips.map((s) => s.order.userId))];
  const [uploadEvents, customerHistory] = await Promise.all([
    // Every upload (first or re-upload) raises one notification, so this is the attempt count.
    prisma.notification.groupBy({
      by: ["orderId"],
      _count: true,
      where: { type: "PAYMENT_SLIP_UPLOADED", orderId: { in: orderIds } },
    }),
    prisma.paymentSlip.findMany({
      where: { order: { userId: { in: userIds } } },
      select: { status: true, order: { select: { userId: true } } },
    }),
  ]);
  const attempts = new Map(uploadEvents.map((e) => [e.orderId, e._count]));
  const history = new Map<string, { verified: number; rejected: number }>();
  for (const h of customerHistory) {
    const x = history.get(h.order.userId) ?? { verified: 0, rejected: 0 };
    if (h.status === "VERIFIED") x.verified += 1;
    if (h.status === "REJECTED") x.rejected += 1;
    history.set(h.order.userId, x);
  }

  const now = Date.now();
  const all = slips.map((s) => {
    const src = slipSource(s);
    return {
      id: s.id,
      orderId: s.orderId,
      orderNumber: s.order.orderNumber,
      orderStatus: s.order.status,
      customer: `${s.order.user.firstName} ${s.order.user.lastName}`,
      phone: s.order.user.phone,
      account: s.order.businessAccount?.name ?? null,
      amount: s.order.items.reduce((sum, it) => sum + it.amount, 0),
      items: s.order.items.map((it) => ({
        name: it.product.name,
        variant: it.variantLabel,
        unit: it.unitLabel,
        qty: it.quantity,
        amount: it.amount,
      })),
      paymentDeadline: s.order.paymentDeadline,
      fileName: s.fileName,
      fileUrl: `/api/orders/${s.orderId}/payment-slip/file`,
      // Paid online: no file to preview, just PayPal's record.
      paypal:
        s.method === "PAYPAL"
          ? { amount: s.paidAmount, currency: s.paidCurrency, captureId: s.paypalCaptureId, refunded: !!s.refundedAt }
          : null,
      isImage: s.mimeType.startsWith("image/"),
      isPdf: s.mimeType === "application/pdf",
      source: src,
      attempt: attempts.get(s.orderId) ?? 1,
      customerHistory: history.get(s.order.userId) ?? { verified: 0, rejected: 0 },
      status: s.status,
      uploadedAt: s.uploadedAt,
      waitingMinutes: s.status === "PENDING" ? Math.floor((now - s.uploadedAt.getTime()) / 60000) : null,
      verifiedAt: s.verifiedAt,
      verifiedBy: s.verifiedBy,
      rejectionReason: s.rejectionReason,
      invoiceRef: s.order.invoice?.referenceNo ?? null,
    };
  });

  const bySource = source ? all.filter((r) => r.source === source) : all;
  const count = (st: PaymentSlipStatus) => bySource.filter((r) => r.status === st).length;
  let rows = status ? bySource.filter((r) => r.status === status) : bySource;
  // The review queue is first-in, first-out; history views are newest first.
  if (status === "PENDING") rows = [...rows].reverse();

  return {
    status,
    source,
    rows,
    counts: {
      ALL: bySource.length,
      PENDING: count("PENDING"),
      VERIFIED: count("VERIFIED"),
      REJECTED: count("REJECTED"),
      customer: all.filter((r) => r.source === "customer").length,
      staff: all.filter((r) => r.source === "staff").length,
    },
    pendingValue: bySource.filter((r) => r.status === "PENDING").reduce((s, r) => s + r.amount, 0),
    readyToInvoice: bySource.filter((r) => r.status === "VERIFIED" && !r.invoiceRef).length,
    oldestPendingMinutes: Math.max(0, ...bySource.map((r) => r.waitingMinutes ?? 0)),
  };
}

/** Orders that are waiting on the customer to upload a slip. */
export async function getAwaitingSlipOrders() {
  const orders = await prisma.order.findMany({
    where: { status: "PAYMENT_PROCESSING", paymentSlip: null },
    orderBy: [{ paymentDeadline: "asc" }, { createdAt: "asc" }],
    take: 20,
    include: { user: true, businessAccount: true, items: true },
  });
  const soon = Date.now() + 24 * 3600 * 1000;
  return orders.map((o) => ({
    id: o.id,
    orderNumber: o.orderNumber,
    dueSoon: o.paymentDeadline != null && o.paymentDeadline.getTime() < soon,
    customer: o.businessAccount?.name ?? `${o.user.firstName} ${o.user.lastName}`,
    amount: o.items.reduce((s, it) => s + it.amount, 0),
    deadline: o.paymentDeadline,
  }));
}

// ---------------------------------------------------------------------------
// CSV
// ---------------------------------------------------------------------------

export function toCsv(header: string[], rows: (string | number | null | undefined)[][]) {
  const esc = (v: string | number | null | undefined) => {
    if (v == null) return "";
    const s = String(v);
    // Guard against spreadsheet formula injection from customer-entered text.
    const safe = /^[=+\-@]/.test(s) && typeof v === "string" ? `'${s}` : s;
    return /[",\n\r]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
  };
  return "﻿" + [header, ...rows].map((r) => r.map(esc).join(",")).join("\r\n");
}

export function csvResponse(filename: string, body: string) {
  return new Response(body, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="${filename}"`,
      "Cache-Control": "no-store",
    },
  });
}

import Link from "next/link";
import { redirect } from "next/navigation";
import { ChevronRight, ShoppingBag, Truck } from "lucide-react";
import { auth } from "@/auth";
import { prisma } from "@/lib/prisma";
import { formatDate, formatMVR, ORDER_STATUS_LABEL } from "@/lib/format";
import { isStaffRole } from "@/lib/roles";
import { expireOverduePayments } from "@/lib/auto-cancel";

export default async function AdminOrdersPage() {
  const session = await auth();
  if (!session?.user || !isStaffRole(session.user.role)) redirect("/admin/login");

  await expireOverduePayments();

  const isDelivery = session.user.role === "DELIVERY";

  const orders = await prisma.order.findMany({
    where: isDelivery
      ? {
          OR: [
            { assignedToId: session.user.id },
            { assignedToId: null, status: "ON_DELIVERY" },
          ],
        }
      : undefined,
    orderBy: { createdAt: "desc" },
    include: { user: true, items: true, businessAccount: true, assignedTo: true },
  });

  const rows = orders.map((o) => ({
    id: o.id,
    orderNumber: o.orderNumber,
    createdAt: o.createdAt,
    customer: `${o.user.firstName} ${o.user.lastName}`,
    account: o.businessAccount?.name ?? null,
    total: o.items.reduce((s, it) => s + it.amount, 0),
    status: o.status,
    assignedTo: o.assignedTo ? `${o.assignedTo.firstName} ${o.assignedTo.lastName}` : null,
  }));

  return (
    <div className="space-y-4">
      <h1 className="text-xl font-bold text-brand-navy">
        {isDelivery ? "My Deliveries" : "Orders & Delivery"}
      </h1>
      {rows.length === 0 && (
        <div className="rounded-lg border border-gray-200 bg-white px-3 py-10 text-center text-sm text-gray-400">
          <ShoppingBag className="mx-auto mb-2 text-gray-300" size={24} />
          No orders yet.
        </div>
      )}

      {/* Phones: tappable cards */}
      <ul className="space-y-2 md:hidden">
        {rows.map((o) => (
          <li key={o.id}>
            <Link
              href={`/admin/orders/${o.id}`}
              className="block rounded-xl border border-gray-200 bg-white p-3 shadow-sm active:bg-gray-50"
            >
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="font-semibold text-gray-800">#{o.orderNumber}</p>
                  <p className="truncate text-sm text-gray-600">{o.customer}</p>
                  {o.account && <p className="truncate text-xs text-gray-400">{o.account}</p>}
                </div>
                <div className="shrink-0 text-right">
                  <p className="font-semibold text-gray-800">MVR {formatMVR(o.total)}</p>
                  <p className="text-xs text-gray-400">{formatDate(o.createdAt)}</p>
                </div>
              </div>
              <div className="mt-2 flex items-center justify-between gap-2 border-t border-gray-100 pt-2">
                <OrderStatusBadge status={o.status} />
                <span className="flex items-center gap-1 truncate text-xs text-gray-500">
                  {o.assignedTo ? (
                    <>
                      <Truck size={13} /> {o.assignedTo}
                    </>
                  ) : (
                    "Not assigned"
                  )}
                  <ChevronRight size={16} className="text-gray-300" />
                </span>
              </div>
            </Link>
          </li>
        ))}
      </ul>

      {/* Tablets and desktops: table */}
      {rows.length > 0 && (
        <div className="hidden overflow-hidden rounded-lg border border-gray-200 bg-white md:block">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-gray-100 text-left text-xs text-gray-400">
                <th className="px-3 py-2.5 font-normal">Order</th>
                <th className="px-3 py-2.5 font-normal">Customer</th>
                <th className="px-3 py-2.5 font-normal">Total</th>
                <th className="px-3 py-2.5 font-normal">Status</th>
                <th className="hidden px-3 py-2.5 font-normal lg:table-cell">Assigned To</th>
                <th className="px-3 py-2.5 font-normal"></th>
              </tr>
            </thead>
            <tbody>
              {rows.map((o) => (
                <tr key={o.id} className="border-b border-gray-50 hover:bg-gray-50">
                  <td className="px-3 py-2.5">
                    <p className="font-medium text-gray-800">#{o.orderNumber}</p>
                    <p className="text-xs text-gray-400">{formatDate(o.createdAt)}</p>
                  </td>
                  <td className="px-3 py-2.5">
                    <p className="text-gray-700">{o.customer}</p>
                    {o.account && <p className="text-xs text-gray-400">{o.account}</p>}
                  </td>
                  <td className="whitespace-nowrap px-3 py-2.5 text-gray-700">MVR {formatMVR(o.total)}</td>
                  <td className="px-3 py-2.5">
                    <OrderStatusBadge status={o.status} />
                  </td>
                  <td className="hidden px-3 py-2.5 text-xs text-gray-500 lg:table-cell">{o.assignedTo ?? "-"}</td>
                  <td className="px-3 py-2.5 text-right">
                    <Link
                      href={`/admin/orders/${o.id}`}
                      className="rounded-md border border-gray-200 px-3 py-1 text-xs font-medium text-brand-green hover:border-brand-green"
                    >
                      Manage
                    </Link>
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

const STATUS_COLOR: Record<string, string> = {
  RECEIVED: "bg-blue-50 text-blue-700",
  ORDER_CONFIRMED: "bg-blue-50 text-blue-700",
  PRICE_QUOTED: "bg-indigo-50 text-indigo-700",
  PAYMENT_PROCESSING: "bg-amber-50 text-amber-700",
  ORDER_INVOICED: "bg-purple-50 text-purple-700",
  ON_DELIVERY: "bg-orange-50 text-orange-700",
  COMPLETE: "bg-green-50 text-green-700",
  CANCELLED: "bg-gray-100 text-gray-500",
};

function OrderStatusBadge({ status }: { status: string }) {
  return (
    <span className={`whitespace-nowrap rounded px-2 py-0.5 text-[11px] font-semibold ${STATUS_COLOR[status] ?? "bg-gray-100 text-gray-600"}`}>
      {ORDER_STATUS_LABEL[status] ?? status}
    </span>
  );
}

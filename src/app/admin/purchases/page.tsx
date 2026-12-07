import Link from "next/link";
import { redirect } from "next/navigation";
import { auth } from "@/auth";
import { prisma } from "@/lib/prisma";
import { Plus, FileText, ChevronRight } from "lucide-react";
import { formatMVR, formatDate } from "@/lib/format";
import { isStaffRole, canManageCatalog } from "@/lib/roles";

const STATUS_BADGE: Record<string, string> = {
  PENDING: "bg-amber-100 text-amber-700",
  APPROVED: "bg-emerald-100 text-emerald-700",
  REJECTED: "bg-red-100 text-red-700",
};

function StatusBadge({ status }: { status: string }) {
  return (
    <span className={`whitespace-nowrap rounded px-2 py-0.5 text-[10px] font-bold ${STATUS_BADGE[status] ?? ""}`}>
      {status}
    </span>
  );
}

export default async function PurchaseInvoicesPage() {
  const session = await auth();
  if (!session?.user || !isStaffRole(session.user.role)) redirect("/admin/login");
  if (!canManageCatalog(session.user.role)) redirect("/admin/orders");

  const invoices = await prisma.purchaseInvoice.findMany({
    orderBy: { createdAt: "desc" },
  });

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="text-xl font-bold text-brand-navy">Purchase Invoices</h1>
        <Link
          href="/admin/purchases/new"
          className="flex items-center gap-1.5 bg-brand-green hover:bg-brand-green-dark text-white text-sm font-semibold px-4 py-2 rounded-md"
        >
          <Plus size={16} /> New Purchase Invoice
        </Link>
      </div>

      {invoices.length === 0 && (
        <div className="rounded-lg border border-gray-200 bg-white px-3 py-10 text-center text-sm text-gray-400">
          <FileText className="mx-auto mb-2 text-gray-300" size={24} />
          No purchase invoices yet.
        </div>
      )}

      {/* Phones: tappable cards */}
      <ul className="space-y-2 md:hidden">
        {invoices.map((inv) => (
          <li key={inv.id}>
            <Link
              href={`/admin/purchases/${inv.id}`}
              className="block rounded-xl border border-gray-200 bg-white p-3 shadow-sm active:bg-gray-50"
            >
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="font-semibold text-gray-800">{inv.invoiceNumber}</p>
                  <p className="truncate text-sm text-gray-600">{inv.shopName}</p>
                </div>
                <div className="shrink-0 text-right">
                  <p className="font-semibold text-gray-800">MVR {formatMVR(inv.totalAmount)}</p>
                  <p className="text-xs text-gray-400">{formatDate(inv.invoiceDate)}</p>
                </div>
              </div>
              <div className="mt-2 flex items-center justify-between gap-2 border-t border-gray-100 pt-2">
                <StatusBadge status={inv.status} />
                <span className="flex items-center gap-1 truncate text-xs text-gray-500">
                  by {inv.createdBy}
                  <ChevronRight size={16} className="text-gray-300" />
                </span>
              </div>
            </Link>
          </li>
        ))}
      </ul>

      {/* Tablets and desktops: table */}
      {invoices.length > 0 && (
        <div className="hidden overflow-hidden rounded-lg border border-gray-200 bg-white md:block">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-gray-100 text-left text-xs text-gray-400">
                <th className="px-3 py-2.5 font-normal">Invoice</th>
                <th className="px-3 py-2.5 font-normal">Shop</th>
                <th className="px-3 py-2.5 font-normal">Total</th>
                <th className="px-3 py-2.5 font-normal">Status</th>
                <th className="hidden px-3 py-2.5 font-normal lg:table-cell">Created By</th>
                <th className="px-3 py-2.5 font-normal"></th>
              </tr>
            </thead>
            <tbody>
              {invoices.map((inv) => (
                <tr key={inv.id} className="border-b border-gray-50 hover:bg-gray-50">
                  <td className="px-3 py-2.5">
                    <p className="font-medium text-gray-800">{inv.invoiceNumber}</p>
                    <p className="text-xs text-gray-400">{formatDate(inv.invoiceDate)}</p>
                  </td>
                  <td className="px-3 py-2.5 text-gray-700">{inv.shopName}</td>
                  <td className="whitespace-nowrap px-3 py-2.5 font-semibold text-gray-800">
                    MVR {formatMVR(inv.totalAmount)}
                  </td>
                  <td className="px-3 py-2.5">
                    <StatusBadge status={inv.status} />
                  </td>
                  <td className="hidden px-3 py-2.5 text-xs text-gray-500 lg:table-cell">{inv.createdBy}</td>
                  <td className="px-3 py-2.5 text-right">
                    <Link
                      href={`/admin/purchases/${inv.id}`}
                      className="rounded-md border border-gray-200 px-3 py-1 text-xs font-medium text-brand-green hover:border-brand-green"
                    >
                      View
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

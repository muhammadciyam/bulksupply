import type { ReactNode } from "react";
import { auth } from "@/auth";
import { isStaffRole, canVerifyPayment } from "@/lib/roles";
import { prisma } from "@/lib/prisma";
import { AdminShell } from "./AdminShell";

export default async function AdminLayout({ children }: { children: ReactNode }) {
  const session = await auth();

  if (!session?.user || !isStaffRole(session.user.role)) {
    return <>{children}</>;
  }

  const pendingSlips = canVerifyPayment(session.user.role)
    ? await prisma.paymentSlip.count({ where: { status: "PENDING" } })
    : 0;

  return (
    <AdminShell
      userName={session.user.name ?? "Staff"}
      role={session.user.role}
      badges={{ "/admin/payments": pendingSlips }}
    >
      {children}
    </AdminShell>
  );
}

"use client";

import { useRef, useState, useTransition } from "react";
import { Trash2, UserPlus, RotateCcw, UserX, ShieldCheck } from "lucide-react";
import { createStaffUser, deactivateStaffUser, reactivateStaffUser, deleteStaffUser } from "../actions";
import { ROLE_LABELS, type StaffRole } from "@/lib/roles";
import { isNextNavigationSignal } from "@/lib/is-redirect-error";

type StaffMember = {
  id: string;
  name: string;
  email: string;
  phone: string;
  role: StaffRole;
  roleLabel: string;
  isActive: boolean;
  isSuper?: boolean;
};

const ROLE_BADGE: Record<StaffRole, string> = {
  ADMIN: "bg-brand-navy text-white",
  CASHIER: "bg-sky-100 text-sky-700",
  DELIVERY: "bg-amber-100 text-amber-700",
};

export function StaffManager({
  staff,
  currentUserId,
  viewerIsSuper,
}: {
  staff: StaffMember[];
  currentUserId: string;
  viewerIsSuper: boolean;
}) {
  const [members, setMembers] = useState(staff);
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState("");
  const formRef = useRef<HTMLFormElement>(null);

  function handleCreate(formData: FormData) {
    setError("");
    const role = (String(formData.get("role") ?? "CASHIER")) as StaffRole;
    const tempId = `temp-${Date.now()}`;
    const optimisticMember: StaffMember = {
      id: tempId,
      name: `${formData.get("firstName")} ${formData.get("lastName")}`,
      email: String(formData.get("email") ?? ""),
      phone: String(formData.get("phone") ?? ""),
      role,
      roleLabel: ROLE_LABELS[role],
      isActive: true,
    };
    setMembers((prev) => [...prev, optimisticMember]);
    formRef.current?.reset();

    startTransition(async () => {
      try {
        const created = await createStaffUser(formData);
        if ("error" in created) throw new Error(created.error);
        setMembers((prev) => prev.map((m) => (m.id === tempId ? created : m)));
      } catch (e) {
        if (isNextNavigationSignal(e)) throw e;
        setMembers((prev) => prev.filter((m) => m.id !== tempId));
        setError(e instanceof Error ? e.message : "Something went wrong");
      }
    });
  }

  function handleDeactivate(id: string) {
    if (!confirm("Deactivate this staff member's access? They can be reactivated later.")) return;
    setError("");
    setMembers((prev) => prev.map((m) => (m.id === id ? { ...m, isActive: false } : m)));
    startTransition(async () => {
      try {
        await deactivateStaffUser(id);
      } catch (e) {
        if (isNextNavigationSignal(e)) throw e;
        setMembers((prev) => prev.map((m) => (m.id === id ? { ...m, isActive: true } : m)));
        setError(e instanceof Error ? e.message : "Could not deactivate that member");
      }
    });
  }

  function handleDelete(m: StaffMember) {
    if (
      !confirm(
        `Permanently delete ${m.name} (${m.email})?

They will be signed out and can't log in again. Deliveries assigned to them become unassigned. This can't be undone.`,
      )
    )
      return;
    setError("");
    const before = members;
    setMembers((prev) => prev.filter((x) => x.id !== m.id));
    startTransition(async () => {
      try {
        await deleteStaffUser(m.id);
      } catch (e) {
        if (isNextNavigationSignal(e)) throw e;
        setMembers(before);
        setError(e instanceof Error ? e.message : "Could not delete that member");
      }
    });
  }

  // Mirrors the server rules in assertCanManageStaff (actions.ts).
  const canDeactivate = (m: StaffMember) =>
    m.id !== currentUserId && !m.isSuper && !m.id.startsWith("temp-") && (m.role !== "ADMIN" || viewerIsSuper);
  const canDelete = (m: StaffMember) => viewerIsSuper && m.id !== currentUserId && !m.isSuper && !m.id.startsWith("temp-");

  function handleReactivate(id: string) {
    setError("");
    setMembers((prev) => prev.map((m) => (m.id === id ? { ...m, isActive: true } : m)));
    startTransition(async () => {
      try {
        await reactivateStaffUser(id);
      } catch (e) {
        if (isNextNavigationSignal(e)) throw e;
        setMembers((prev) => prev.map((m) => (m.id === id ? { ...m, isActive: false } : m)));
        setError(e instanceof Error ? e.message : "Could not reactivate that member");
      }
    });
  }

  return (
    <div className="space-y-6 max-w-3xl">
      {error && <p className="text-sm text-brand-red">{error}</p>}
      <div className="bg-white border border-gray-200 rounded-lg overflow-x-auto">
        <table className="w-full text-sm">
          <thead>
            <tr className="text-left text-gray-400 text-xs border-b border-gray-100">
              <th className="font-normal px-3 py-2.5 sm:px-4">Name</th>
              <th className="hidden font-normal px-4 py-2.5 sm:table-cell">Contact</th>
              <th className="font-normal px-3 py-2.5 sm:px-4">Role</th>
              <th className="font-normal px-3 py-2.5 sm:px-4"></th>
            </tr>
          </thead>
          <tbody>
            {members.map((m) => (
              <tr key={m.id} className={`border-b border-gray-50 ${m.isActive ? "" : "opacity-50"}`}>
                <td className="px-3 py-3 sm:px-4">
                  <p className="font-medium text-gray-800">{m.name}</p>
                  {/* On phones the contact column is hidden, so show it here */}
                  <p className="break-all text-xs text-gray-400 sm:hidden">
                    {m.email}
                    <br />
                    {m.phone}
                  </p>
                </td>
                <td className="hidden px-4 py-3 text-xs text-gray-500 sm:table-cell">
                  {m.email}
                  <br />
                  {m.phone}
                </td>
                <td className="px-3 py-3 sm:px-4">
                  <div className="flex flex-wrap gap-1.5">
                    <span className={`whitespace-nowrap text-[10px] font-bold px-2 py-1 rounded ${ROLE_BADGE[m.role]}`}>
                      {m.roleLabel}
                    </span>
                    {m.isSuper && (
                      <span className="inline-flex items-center gap-1 whitespace-nowrap text-[10px] font-bold px-2 py-1 rounded bg-amber-400 text-green-950">
                        <ShieldCheck size={11} /> Super Admin
                      </span>
                    )}
                    {m.id === currentUserId && (
                      <span className="text-[10px] font-bold px-2 py-1 rounded bg-gray-100 text-gray-500">You</span>
                    )}
                    {!m.isActive && (
                      <span className="text-[10px] font-bold px-2 py-1 rounded bg-gray-100 text-gray-500">
                        Inactive
                      </span>
                    )}
                  </div>
                </td>
                <td className="px-3 py-3 text-right sm:px-4">
                  <div className="flex justify-end gap-1">
                    {canDeactivate(m) &&
                      (m.isActive ? (
                        <button
                          onClick={() => handleDeactivate(m.id)}
                          disabled={pending}
                          className="rounded-lg p-2 text-gray-400 hover:bg-amber-50 hover:text-amber-600"
                          title="Deactivate (can be undone)"
                          aria-label={`Deactivate ${m.name}`}
                        >
                          <UserX size={16} />
                        </button>
                      ) : (
                        <button
                          onClick={() => handleReactivate(m.id)}
                          disabled={pending}
                          className="rounded-lg p-2 text-gray-400 hover:bg-green-50 hover:text-brand-green"
                          title="Reactivate"
                          aria-label={`Reactivate ${m.name}`}
                        >
                          <RotateCcw size={16} />
                        </button>
                      ))}
                    {canDelete(m) && (
                      <button
                        onClick={() => handleDelete(m)}
                        disabled={pending}
                        className="rounded-lg p-2 text-gray-300 hover:bg-red-50 hover:text-brand-red"
                        title="Delete permanently"
                        aria-label={`Delete ${m.name}`}
                      >
                        <Trash2 size={16} />
                      </button>
                    )}
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <form
        ref={formRef}
        action={handleCreate}
        className="bg-white border border-gray-200 rounded-lg p-4 sm:p-6 space-y-4"
      >
        <h2 className="text-sm font-semibold text-gray-700 flex items-center gap-2">
          <UserPlus size={16} /> Add Staff Member
        </h2>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <input
            name="firstName"
            placeholder="First Name"
            required
            className="border border-gray-300 rounded px-3 py-2 bg-gray-50 text-base sm:text-sm"
          />
          <input
            name="lastName"
            placeholder="Last Name"
            required
            className="border border-gray-300 rounded px-3 py-2 bg-gray-50 text-base sm:text-sm"
          />
          <input
            name="email"
            type="email"
            placeholder="Email"
            required
            className="border border-gray-300 rounded px-3 py-2 bg-gray-50 text-base sm:text-sm"
          />
          <input
            name="phone"
            placeholder="Contact Number"
            required
            className="border border-gray-300 rounded px-3 py-2 bg-gray-50 text-base sm:text-sm"
          />
          <input
            name="password"
            type="password"
            placeholder="Temporary Password"
            required
            className="border border-gray-300 rounded px-3 py-2 bg-gray-50 text-base sm:text-sm"
          />
          <select
            name="role"
            defaultValue="CASHIER"
            className="border border-gray-300 rounded px-3 py-2 bg-gray-50 text-base sm:text-sm"
          >
            <option value="CASHIER">Cashier</option>
            <option value="DELIVERY">Godown / Delivery Staff</option>
            {viewerIsSuper && <option value="ADMIN">Admin</option>}
          </select>
        </div>
        {error && <p className="text-sm text-brand-red">{error}</p>}
        <button
          type="submit"
          disabled={pending}
          className="bg-brand-green hover:bg-brand-green-dark text-white font-semibold px-5 py-2 rounded text-sm disabled:opacity-60"
        >
          {pending ? "Adding..." : "Add Staff Member"}
        </button>
      </form>
    </div>
  );
}

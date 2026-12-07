// Server-only. The super admin is an Admin with extra powers: only they can
// permanently delete staff accounts, and they manage other Admins. Nobody can
// deactivate or delete a super admin from the Staff page.
//
// Set SUPER_ADMIN_EMAILS in .env (comma-separated) to change who it is; the
// default keeps the shop owner as super admin when the variable isn't set.
const DEFAULT_SUPER_ADMINS = "siyam69@gmail.com";

function superAdminEmails(): string[] {
  return (process.env.SUPER_ADMIN_EMAILS || DEFAULT_SUPER_ADMINS)
    .split(",")
    .map((e) => e.trim().toLowerCase())
    .filter(Boolean);
}

/** Super admin = an active ADMIN whose email is on the list. */
export function isSuperAdmin(user: { email: string; role: string } | null | undefined): boolean {
  return !!user && user.role === "ADMIN" && superAdminEmails().includes(user.email.trim().toLowerCase());
}

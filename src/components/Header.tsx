"use client";

import { Suspense, useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useSession, signOut } from "next-auth/react";
import { Flame, LayoutDashboard, LogOut, PackageSearch, Search, ShoppingCart, Store, UserCircle, X } from "lucide-react";
import { Logo } from "./Logo";
import { AuthModal } from "./AuthModal";
import { useCartStore } from "@/lib/cart-store";
import { isStaffRole, ROLE_LABELS, type StaffRole } from "@/lib/roles";

type Account = { id: string; name: string; status: string };

// Reports ?q= changes. Kept in its own Suspense boundary so reading search
// params doesn't stop the rest of the header (or static pages) from prerendering.
function SearchQuerySync({ onQuery }: { onQuery: (q: string) => void }) {
  const q = useSearchParams().get("q") ?? "";
  useEffect(() => onQuery(q), [q, onQuery]);
  return null;
}

export function Header({ activeQuery = "" }: { activeQuery?: string }) {
  const { data: session, status } = useSession();
  const staffRole = isStaffRole(session?.user?.role) ? (session!.user!.role as StaffRole) : null;
  const router = useRouter();
  const [authOpen, setAuthOpen] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [accounts, setAccounts] = useState<Account[]>([]);
  const [query, setQuery] = useState(activeQuery);
  const pathname = usePathname();
  const lastPushed = useRef(activeQuery);
  const menuRef = useRef<HTMLDivElement>(null);

  const totalItems = useCartStore((s) => s.totalItems());
  const activeAccountId = useCartStore((s) => s.activeAccountId);
  const setActiveAccount = useCartStore((s) => s.setActiveAccount);
  const openCartDrawer = useCartStore((s) => s.openDrawer);

  useEffect(() => {
    if (status === "authenticated") {
      fetch("/api/accounts")
        .then((r) => r.json())
        .then((d) => {
          setAccounts(d.accounts ?? []);
          if (!activeAccountId && d.accounts?.length) {
            setActiveAccount(d.accounts[0].id);
          }
        });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [status]);

  useEffect(() => {
    function onClick(e: MouseEvent) {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setMenuOpen(false);
      }
    }
    document.addEventListener("mousedown", onClick);
    return () => document.removeEventListener("mousedown", onClick);
  }, []);

  const activeAccount = accounts.find((a) => a.id === activeAccountId) ?? accounts[0];

  // Keep the search box in sync with ?q= (e.g. after back/forward or a category click).
  const syncFromUrl = useCallback((q: string) => {
    if (q.trim() === lastPushed.current.trim()) return;
    lastPushed.current = q;
    setQuery(q);
  }, []);

  function searchUrl(value: string) {
    // Preserve the selected category while searching on the home page.
    const params = new URLSearchParams(pathname === "/" ? window.location.search : "");
    const trimmed = value.trim();
    if (trimmed) params.set("q", trimmed);
    else params.delete("q");
    const qs = params.toString();
    return qs ? `/?${qs}` : "/";
  }

  // Shortlist products live as the user types on the home page. The product
  // grid filters the catalogue saved on the device, so only the URL needs to
  // change (no server round trip).
  useEffect(() => {
    if (pathname !== "/") return;
    if (query.trim() === lastPushed.current.trim()) return;
    const t = setTimeout(() => {
      lastPushed.current = query;
      window.history.replaceState(null, "", searchUrl(query));
    }, 150);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [query, pathname]);

  function handleSearch(e: React.FormEvent) {
    e.preventDefault();
    lastPushed.current = query;
    if (pathname === "/") window.history.replaceState(null, "", searchUrl(query));
    else router.push(searchUrl(query));
  }

  const searchInputProps = {
    value: query,
    onChange: (e: React.ChangeEvent<HTMLInputElement>) => setQuery(e.target.value),
    placeholder: "Search your products from here",
    className: "bg-transparent outline-none text-sm w-full",
    type: "search" as const,
    enterKeyHint: "search" as const,
  };

  const clearButton = query && (
    <button
      type="button"
      onClick={() => setQuery("")}
      aria-label="Clear search"
      className="text-gray-400 hover:text-gray-600 shrink-0"
    >
      <X size={16} />
    </button>
  );

  return (
    <>
      <Suspense fallback={null}>
        <SearchQuerySync onQuery={syncFromUrl} />
      </Suspense>
      <header className="border-b border-gray-200 bg-white sticky top-0 z-40">
        <div className="max-w-[1600px] mx-auto px-3 sm:px-4 py-2.5 sm:py-3 flex items-center gap-2 sm:gap-4">
          <Logo />
          <form onSubmit={handleSearch} className="flex-1 hidden md:flex">
            <div className="w-full flex items-center bg-gray-100 rounded-md px-3 py-2 gap-2">
              <Search size={16} className="text-gray-400" />
              <input {...searchInputProps} />
              {clearButton}
            </div>
          </form>
          <div className="flex items-center gap-1.5 sm:gap-2 ml-auto relative" ref={menuRef}>
            {status === "authenticated" && (
              <button
                onClick={() => setMenuOpen((v) => !v)}
                className="hidden md:flex items-center gap-1.5 border border-gray-200 rounded-md px-3 py-1.5 text-sm font-semibold text-gray-700 hover:border-brand-green transition-colors max-w-[160px] lg:max-w-none"
              >
                <Store size={16} className="shrink-0" />
                <span className="truncate">{activeAccount ? activeAccount.name.toUpperCase() : "ACCOUNT"}</span>
              </button>
            )}

            <Link
              href="/deals"
              title="Deals"
              className="flex items-center justify-center gap-1 h-9 px-2 rounded-md text-red-600 hover:bg-red-50 transition-colors shrink-0 text-sm font-bold"
            >
              <Flame size={19} className="fill-orange-400 text-red-600" />
              <span className="hidden sm:inline">Deals</span>
            </Link>

            <Link
              href="/track"
              title="Track order"
              className="flex items-center justify-center gap-1.5 h-9 px-2 rounded-md text-gray-700 hover:bg-gray-100 transition-colors shrink-0 text-sm font-medium"
            >
              <PackageSearch size={19} />
              <span className="hidden lg:inline">Track order</span>
            </Link>

            <button
              onClick={openCartDrawer}
              className="relative flex items-center justify-center h-9 w-9 rounded-full text-gray-700 hover:bg-gray-100 transition-colors shrink-0"
            >
              <ShoppingCart size={19} />
              {totalItems > 0 && (
                <span className="absolute -top-1 -right-1 bg-brand-red text-white text-[10px] font-bold h-4 w-4 rounded-full flex items-center justify-center">
                  {totalItems}
                </span>
              )}
            </button>

            {status === "authenticated" ? (
              <div className="relative">
                <button
                  onClick={() => setMenuOpen((v) => !v)}
                  className="flex items-center justify-center h-9 w-9 rounded-full text-gray-700 hover:bg-gray-100 transition-colors"
                >
                  <UserCircle size={20} />
                </button>
                {menuOpen && (
                  <div className="absolute right-0 mt-2 w-56 bg-white border border-gray-200 rounded-md shadow-lg py-2 text-sm">
                    {staffRole && (
                      <>
                        <Link
                          href="/admin"
                          className="flex items-center gap-2 px-4 py-2 text-brand-green font-semibold hover:bg-gray-50"
                          onClick={() => setMenuOpen(false)}
                        >
                          <LayoutDashboard size={14} /> {ROLE_LABELS[staffRole]} Panel
                        </Link>
                        <div className="border-t border-gray-100 my-1" />
                      </>
                    )}
                    <Link href="/account/profile" className="block px-4 py-2 hover:bg-gray-50" onClick={() => setMenuOpen(false)}>
                      Profile
                    </Link>
                    <Link href="/account/orders" className="block px-4 py-2 hover:bg-gray-50" onClick={() => setMenuOpen(false)}>
                      My Orders
                    </Link>
                    <Link href="/account/accounts" className="block px-4 py-2 hover:bg-gray-50" onClick={() => setMenuOpen(false)}>
                      My Accounts
                    </Link>
                    {accounts.length > 0 && (
                      <>
                        <div className="border-t border-gray-100 my-1" />
                        <p className="px-4 pt-1 pb-1 text-xs text-gray-400">Select an account</p>
                        {accounts.map((a) => (
                          <button
                            key={a.id}
                            onClick={() => {
                              setActiveAccount(a.id);
                              setMenuOpen(false);
                            }}
                            className="w-full flex items-center gap-2 px-4 py-1.5 hover:bg-gray-50 text-left"
                          >
                            <span
                              className={`h-3.5 w-3.5 rounded-full border-2 shrink-0 ${
                                activeAccount && a.id === activeAccount.id
                                  ? "border-brand-green bg-brand-green"
                                  : "border-gray-300"
                              }`}
                            />
                            <span className="truncate">{a.name}</span>
                          </button>
                        ))}
                      </>
                    )}
                    <div className="border-t border-gray-100 my-1" />
                    <button
                      onClick={() => signOut({ callbackUrl: "/" })}
                      className="w-full flex items-center gap-2 px-4 py-2 text-brand-red hover:bg-gray-50"
                    >
                      <LogOut size={14} /> Logout
                    </button>
                  </div>
                )}
              </div>
            ) : (
              <button
                onClick={() => setAuthOpen(true)}
                className="bg-brand-green hover:bg-brand-green-dark text-white text-xs sm:text-sm font-semibold px-2.5 sm:px-4 py-1.5 sm:py-2 rounded-md whitespace-nowrap shrink-0"
              >
                <span className="sm:hidden">Login</span>
                <span className="hidden sm:inline">Login / Register</span>
              </button>
            )}
          </div>
        </div>
        <form onSubmit={handleSearch} className="md:hidden px-3 pb-2.5">
          <div className="w-full flex items-center bg-gray-100 rounded-md px-3 py-2 gap-2">
            <Search size={16} className="text-gray-400 shrink-0" />
            <input {...searchInputProps} />
            {clearButton}
          </div>
        </form>
      </header>
      {authOpen && <AuthModal onClose={() => setAuthOpen(false)} />}
    </>
  );
}

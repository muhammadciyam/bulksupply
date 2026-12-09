import Link from "next/link";
import { ChevronDown, LayoutGrid } from "lucide-react";
import { getCategories } from "@/lib/cached-data";
import { categoryStyle } from "@/lib/category-style";

export async function CategorySidebar({ activeSlug }: { activeSlug?: string }) {
  const categories = await getCategories();
  const topLevel = categories.filter((c) => !c.parentId);

  const rowClass = (active: boolean) =>
    `group flex items-center gap-2.5 rounded-lg px-2 py-1.5 text-sm transition-colors ${
      active ? "bg-brand-green/10 font-semibold text-brand-green" : "text-gray-700 hover:bg-gray-50 hover:text-brand-green"
    }`;

  return (
    <aside className="hidden md:block md:w-52 lg:w-56 shrink-0 md:sticky md:top-24 md:self-start">
      <nav
        aria-label="Categories"
        className="rounded-xl border border-gray-200 bg-white p-2 shadow-sm md:max-h-[calc(100vh-7rem)] md:overflow-y-auto"
      >
        <p className="px-2 pb-1.5 pt-1 text-[11px] font-semibold uppercase tracking-wider text-gray-400">Shop by category</p>
        <Link href="/" className={rowClass(!activeSlug)} aria-current={!activeSlug ? "page" : undefined}>
          <span
            className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg ${
              !activeSlug ? "bg-brand-green text-white" : "bg-gray-100 text-gray-500"
            }`}
          >
            <LayoutGrid size={16} />
          </span>
          All Products
        </Link>

        <ul className="mt-1 space-y-0.5">
          {topLevel.map((c) => {
            const children = categories.filter((sub) => sub.parentId === c.id);
            const isActiveBranch = activeSlug === c.slug || children.some((sub) => sub.slug === activeSlug);
            const { Icon, chip } = categoryStyle(c.name);
            const active = activeSlug === c.slug;
            // Clicking an open category again closes it and goes back to All Products.
            return (
              <li key={c.id}>
                <Link
                  href={isActiveBranch ? "/" : `/?category=${c.slug}`}
                  className={rowClass(active)}
                  aria-current={active ? "page" : undefined}
                  aria-expanded={children.length > 0 ? isActiveBranch : undefined}
                  title={isActiveBranch ? "Click again to show all products" : undefined}
                >
                  <span
                    className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg transition-transform group-hover:scale-105 ${chip}`}
                  >
                    <Icon size={16} />
                  </span>
                  <span className="flex-1 leading-tight">{c.name}</span>
                  {children.length > 0 && (
                    <ChevronDown
                      size={14}
                      className={`shrink-0 text-gray-400 transition-transform ${isActiveBranch ? "rotate-180 text-brand-green" : ""}`}
                    />
                  )}
                </Link>
                {children.length > 0 && isActiveBranch && (
                  <ul className="mb-1 ml-6 mt-0.5 space-y-0.5 border-l border-gray-100 pl-3">
                    {children.map((sub) => (
                      <li key={sub.id}>
                        <Link
                          href={`/?category=${sub.slug}`}
                          aria-current={activeSlug === sub.slug ? "page" : undefined}
                          className={`block rounded-md px-2 py-1 text-[13px] ${
                            activeSlug === sub.slug
                              ? "bg-brand-green/10 font-semibold text-brand-green"
                              : "text-gray-500 hover:text-brand-green"
                          }`}
                        >
                          {sub.name}
                        </Link>
                      </li>
                    ))}
                  </ul>
                )}
              </li>
            );
          })}
        </ul>
      </nav>
    </aside>
  );
}

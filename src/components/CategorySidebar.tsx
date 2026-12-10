import Link from "next/link";
import { ChevronDown, LayoutGrid } from "lucide-react";
import { getCategories } from "@/lib/cached-data";
import { categoryStyle } from "@/lib/category-style";

export async function CategorySidebar({ activeSlug }: { activeSlug?: string }) {
  const categories = await getCategories();
  const topLevel = categories.filter((c) => !c.parentId);

  const rowClass = (active: boolean) =>
    `group flex items-center gap-2 rounded-lg px-1.5 py-1 text-[13px] transition-colors ${
      active ? "bg-brand-green/10 font-semibold text-brand-green" : "text-gray-700 hover:bg-gray-50 hover:text-brand-green"
    }`;

  return (
    <aside className="hidden md:block md:w-44 lg:w-52 xl:w-56 shrink-0 md:sticky md:top-24 md:self-start">
      <nav
        aria-label="Categories"
        className="rounded-xl border border-gray-200 bg-white p-1.5 lg:p-2 shadow-sm md:max-h-[calc(100vh-7rem)] md:overflow-y-auto [scrollbar-width:thin]"
      >
        <p className="px-2 pb-1.5 pt-1 text-[11px] font-semibold uppercase tracking-wider text-gray-400">Shop by category</p>
        <Link href="/" className={rowClass(!activeSlug)} aria-current={!activeSlug ? "page" : undefined}>
          <span
            className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-lg ${
              !activeSlug ? "bg-brand-green text-white" : "bg-gray-100 text-gray-500"
            }`}
          >
            <LayoutGrid size={14} />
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
                    className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-lg transition-transform group-hover:scale-105 ${chip}`}
                  >
                    <Icon size={14} />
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
                  <ul className="mb-1 ml-[18px] mt-0.5 space-y-px border-l border-gray-100 pl-1.5">
                    {children.map((sub) => {
                      const { Icon: SubIcon, chip: subChip } = categoryStyle(sub.name);
                      const subActive = activeSlug === sub.slug;
                      return (
                        <li key={sub.id}>
                          <Link
                            href={`/?category=${sub.slug}`}
                            aria-current={subActive ? "page" : undefined}
                            className={`group/sub flex items-center gap-1.5 rounded-md px-1.5 py-[3px] text-xs leading-tight transition-colors ${
                              subActive
                                ? "bg-brand-green/10 font-semibold text-brand-green"
                                : "text-gray-600 hover:bg-gray-50 hover:text-brand-green"
                            }`}
                          >
                            <span
                              className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-md transition-transform group-hover/sub:scale-110 ${subChip}`}
                            >
                              <SubIcon size={11} />
                            </span>
                            <span className="min-w-0">{sub.name}</span>
                          </Link>
                        </li>
                      );
                    })}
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

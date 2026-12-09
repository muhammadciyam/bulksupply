import Link from "next/link";
import { redirect } from "next/navigation";
import { auth } from "@/auth";
import { prisma } from "@/lib/prisma";
import { ChevronDown, Plus } from "lucide-react";
import { isStaffRole, canManageCatalog } from "@/lib/roles";
import { CategoryManager } from "./CategoryManager";
import { ProductList, type ProductRow } from "./ProductList";

export default async function AdminProductsPage() {
  const session = await auth();
  if (!session?.user || !isStaffRole(session.user.role)) redirect("/admin/login");
  if (!canManageCatalog(session.user.role)) redirect("/admin/orders");

  const [products, categories] = await Promise.all([
    prisma.product.findMany({
      include: {
        category: true,
        extraCategories: { include: { category: { select: { name: true } } } },
        units: true,
        inventory: true,
        images: { orderBy: { sortOrder: "asc" }, take: 1 },
        _count: { select: { images: true } },
      },
      orderBy: { createdAt: "desc" },
    }),
    prisma.category.findMany({
      include: { _count: { select: { products: true } } },
      orderBy: { sortOrder: "asc" },
    }),
  ]);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="text-xl font-bold text-brand-navy">Products</h1>
        <Link
          href="/admin/products/new"
          className="flex items-center gap-1.5 bg-brand-green hover:bg-brand-green-dark text-white text-sm font-semibold px-4 py-2 rounded-md"
        >
          <Plus size={16} /> Add Product
        </Link>
      </div>

      <details className="group rounded-lg border border-gray-200 bg-white">
        <summary className="flex cursor-pointer list-none items-center justify-between px-4 py-3 text-sm font-medium text-gray-700 [&::-webkit-details-marker]:hidden">
          <span>
            Categories <span className="text-gray-400">({categories.length})</span>
          </span>
          <ChevronDown size={16} className="text-gray-400 transition-transform group-open:rotate-180" />
        </summary>
        {/* CategoryManager brings its own card + heading; flatten them inside this panel */}
        <div className="border-t border-gray-100 [&>div]:rounded-none [&>div]:border-0 [&>div>h2]:hidden">
          <CategoryManager
            initialCategories={categories.map((c) => ({
              id: c.id,
              name: c.name,
              productCount: c._count.products,
              parentId: c.parentId,
            }))}
          />
        </div>
      </details>

      <ProductList
        categories={categories.map((c) => ({ id: c.id, name: c.name }))}
        products={products.map((p): ProductRow => {
          const unit = p.units.find((u) => u.isDefault) ?? p.units[0];
          return {
            id: p.id,
            name: p.name,
            sku: p.sku,
            categoryId: p.categoryId,
            categoryName: p.category.name,
            extraCategoryIds: p.extraCategories.map((c) => c.categoryId),
            extraCategoryNames: p.extraCategories.map((c) => c.category.name),
            imageUrl: p.images[0]?.imageUrl ?? null,
            imageCount: p._count.images,
            price: unit?.price ?? null,
            priceByPhoto: p.priceByPhoto,
            unitLabel: unit?.label ?? null,
            unitCount: p.units.length,
            stock: p.inventory?.quantityOnHand ?? null,
            stockStatus: p.stockStatus,
          };
        })}
      />
    </div>
  );
}

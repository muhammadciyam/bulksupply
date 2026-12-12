import { redirect } from "next/navigation";
import { auth } from "@/auth";
import { prisma } from "@/lib/prisma";
import { isStaffRole, canManageCatalog } from "@/lib/roles";
import { DealManager, type AdminDeal, type DealCategoryOption, type DealProductOption } from "./DealManager";

export default async function AdminDealsPage() {
  const session = await auth();
  if (!session?.user || !isStaffRole(session.user.role)) redirect("/admin/login");
  if (!canManageCatalog(session.user.role)) redirect("/admin/orders");

  const [products, deals, categories] = await Promise.all([
    prisma.product.findMany({
      select: {
        id: true,
        name: true,
        sku: true,
        categoryId: true,
        extraCategories: { select: { categoryId: true } },
        units: { orderBy: { isDefault: "desc" }, take: 1, select: { label: true, price: true } },
        images: { orderBy: { sortOrder: "asc" }, take: 1, select: { imageUrl: true } },
      },
      orderBy: { name: "asc" },
    }),
    prisma.deal.findMany({
      // Everything not ended, plus the 30 most recently ended.
      orderBy: { endsAt: "desc" },
      take: 200,
      include: {
        product: {
          select: {
            name: true,
            sku: true,
            slug: true,
            units: { orderBy: { isDefault: "desc" }, take: 1, select: { price: true } },
            images: { orderBy: { sortOrder: "asc" }, take: 1, select: { imageUrl: true } },
          },
        },
      },
    }),
    prisma.category.findMany({ select: { id: true, name: true, parentId: true }, orderBy: [{ sortOrder: "asc" }, { name: "asc" }] }),
  ]);

  const options: DealProductOption[] = products.map((p) => ({
    id: p.id,
    name: p.name,
    sku: p.sku,
    imageUrl: p.images[0]?.imageUrl ?? null,
    price: p.units[0]?.price ?? null,
    unitLabel: p.units[0]?.label ?? null,
    categoryIds: [p.categoryId, ...p.extraCategories.map((c) => c.categoryId)],
  }));

  // Departments, each followed by its subcategories; a department also covers its subcategories.
  const categoryOptions: DealCategoryOption[] = [];
  for (const top of categories.filter((c) => !c.parentId)) {
    const subs = categories.filter((c) => c.parentId === top.id);
    categoryOptions.push({ id: top.id, label: top.name, ids: [top.id, ...subs.map((c) => c.id)] });
    for (const sub of subs) categoryOptions.push({ id: sub.id, label: `${top.name} › ${sub.name}`, ids: [sub.id] });
  }
  const rows: AdminDeal[] = deals.map((d) => ({
    id: d.id,
    kind: d.kind,
    percent: d.percent,
    startsAt: d.startsAt.toISOString(),
    endsAt: d.endsAt.toISOString(),
    maxQty: d.maxQty,
    soldQty: d.soldQty,
    productName: d.product.name,
    productSku: d.product.sku,
    productSlug: d.product.slug,
    imageUrl: d.product.images[0]?.imageUrl ?? null,
    price: d.product.units[0]?.price ?? null,
  }));

  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-xl font-bold text-brand-navy">Deals</h1>
        <p className="text-sm text-gray-500">
          Run flash deals and limited-time discounts. The discount comes off every pack size and photo price of the product,
          on the shop and at checkout.
        </p>
      </div>
      <DealManager products={options} categories={categoryOptions} deals={rows} />
    </div>
  );
}

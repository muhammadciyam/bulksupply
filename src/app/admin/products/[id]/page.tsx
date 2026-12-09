import { redirect, notFound } from "next/navigation";
import { auth } from "@/auth";
import { prisma } from "@/lib/prisma";
import { ProductForm } from "../ProductForm";
import { updateProduct, deleteProduct, getGstPercent } from "../../actions";
import { DeleteButton } from "./DeleteButton";
import { isStaffRole, canManageCatalog } from "@/lib/roles";

export default async function EditProductPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ imageError?: string }>;
}) {
  const session = await auth();
  if (!session?.user || !isStaffRole(session.user.role)) redirect("/admin/login");
  if (!canManageCatalog(session.user.role)) redirect("/admin/orders");

  const { id } = await params;
  const { imageError } = await searchParams;
  const [product, categories, gstPercent] = await Promise.all([
    prisma.product.findUnique({
      where: { id },
      include: {
        units: true,
        images: { orderBy: { sortOrder: "asc" } },
        extraCategories: { select: { categoryId: true } },
      },
    }),
    prisma.category.findMany({ orderBy: { sortOrder: "asc" } }),
    getGstPercent(),
  ]);

  if (!product) notFound();

  const updateWithId = updateProduct.bind(null, product.id);
  const deleteWithId = deleteProduct.bind(null, product.id);

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <h1 className="text-xl font-bold text-brand-navy">Edit Product</h1>
        <DeleteButton action={deleteWithId} />
      </div>
      {imageError && (
        <p className="text-sm text-brand-red bg-red-50 border border-red-100 rounded px-3 py-2">
          {imageError}
        </p>
      )}
      <ProductForm
        categories={categories}
        action={updateWithId}
        submitLabel="Save Changes"
        productId={product.id}
        gstPercent={gstPercent}
        initial={{
          name: product.name,
          categoryId: product.categoryId,
          extraCategoryIds: product.extraCategories.map((c) => c.categoryId),
          priceByPhoto: product.priceByPhoto,
          description: product.description ?? "",
          stockStatus: product.stockStatus,
          videoUrl: product.videoUrl,
          images: product.images.map((img) => ({
            id: img.id,
            imageUrl: img.imageUrl,
            label: img.label,
            price: img.price,
            outOfStock: img.outOfStock,
            stockQty: img.stockQty,
          })),
          units: product.units.map((u) => ({
            id: u.id,
            label: u.label,
            packSize: u.packSize,
            price: String(u.price),
            priceExGst: u.priceExGst != null ? String(u.priceExGst) : "",
            gstApplicable: u.gstApplicable,
            costPrice: u.costPrice != null ? String(u.costPrice) : "",
            costPriceIncGst: u.costPriceIncGst != null ? String(u.costPriceIncGst) : "",
          })),
        }}
      />
    </div>
  );
}

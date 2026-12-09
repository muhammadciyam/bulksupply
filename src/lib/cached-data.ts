import { unstable_cache } from "next/cache";
import { Prisma } from "@prisma/client";
import { prisma } from "./prisma";
import { toTaxMode, type TaxSettings } from "./tax";

// Read-heavy storefront data, cached in memory (Next.js Data Cache) to avoid
// hitting Supabase on every request. Invalidated on-demand via revalidateTag
// from the admin actions that mutate this data, with a time-based fallback.

export const getStorefrontProducts = unstable_cache(
  async (where: Prisma.ProductWhereInput) => {
    return prisma.product.findMany({
      where,
      include: {
        units: { orderBy: { isDefault: "desc" } },
        images: { orderBy: { sortOrder: "asc" } },
        extraCategories: { select: { categoryId: true } },
      },
      orderBy: { createdAt: "desc" },
    });
  },
  ["storefront-products"],
  { tags: ["products"], revalidate: 60 }
);

export const getBannerImages = unstable_cache(
  async () => {
    return prisma.bannerImage.findMany({ orderBy: [{ slot: "asc" }, { sortOrder: "asc" }] });
  },
  ["banner-images"],
  { tags: ["banners"], revalidate: 60 }
);

export const getCategories = unstable_cache(
  async () => {
    return prisma.category.findMany({ orderBy: { sortOrder: "asc" } });
  },
  ["categories"],
  { tags: ["categories"], revalidate: 60 }
);

// Shop-wide tax mode + GST rate, used to price the storefront and checkout.
export const getTaxSettings = unstable_cache(
  async (): Promise<TaxSettings> => {
    const s = await prisma.appSettings.findUnique({
      where: { id: "singleton" },
      select: { taxMode: true, gstPercent: true },
    });
    return { mode: toTaxMode(s?.taxMode), rate: s?.gstPercent ?? 0 };
  },
  ["tax-settings"],
  { tags: ["tax-settings"], revalidate: 300 }
);

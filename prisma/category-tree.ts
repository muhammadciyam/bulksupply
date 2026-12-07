import type { PrismaClient } from "@prisma/client";

// The storefront's category tree: top-level departments, each with one level of
// subcategories (the admin and storefront only support one level). Names are
// unique across the whole tree. Existing categories are matched by name and
// moved under their department, so their products are kept.
export const CATEGORY_TREE: { name: string; children: string[] }[] = [
  {
    name: "Grocery",
    children: [
      "Dairy",
      "Tea",
      "Coffee & Instants",
      "Beverages",
      "Rice, Flour & Pulses",
      "Grains Cereals & Spreads",
      "Noodles & Pasta",
      "Cooking & Baking",
      "Sauces & Oils",
      "Spices & Seasonings",
      "Canned Foods",
      "Frozen Foods",
      "Dates & Dried Fruits",
      "Confectionaries & Snacks",
    ],
  },
  {
    name: "Health & Beauty",
    children: ["Personal Care", "Hair Care", "Skin Care", "Oral Care", "Health & First Aid"],
  },
  {
    name: "Baby & Kids",
    children: ["Wipes & Diapers", "Baby Food", "Baby Care", "Toys & Games"],
  },
  {
    name: "Household & Cleaning",
    children: ["Household & Others", "Laundry", "Cleaning Supplies", "Tissue & Paper Rolls", "Pest Control"],
  },
  {
    name: "Clothing & Fashion",
    children: [
      "Men's Clothing",
      "Women's Clothing",
      "Kids' Clothing",
      "Innerwear & Sleepwear",
      "Uniforms & Workwear",
      "Footwear",
      "Bags & Accessories",
    ],
  },
  {
    name: "Electronics",
    children: [
      "Mobile Phones & Tablets",
      "Mobile Accessories",
      "Computers & Laptops",
      "TV & Audio",
      "Home Appliances",
      "Kitchen Appliances",
      "Lighting & Electrical",
      "Batteries & Power",
    ],
  },
  {
    name: "Home & Kitchen",
    children: ["Cookware", "Dinnerware & Glassware", "Storage & Containers", "Bedding & Linen", "Home Décor"],
  },
  {
    name: "Packaging & Disposables",
    children: ["Disposable Cups & Plates", "Food Packaging & Wraps", "Garbage Bags"],
  },
  {
    name: "Stationery & Office",
    children: ["School Supplies", "Office Supplies", "Paper & Printing"],
  },
  {
    name: "Hardware & Tools",
    children: ["Hand Tools", "Plumbing & Fittings", "Paint & Supplies", "Fishing & Marine"],
  },
];

export function slugify(s: string) {
  return s
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/&/g, "and")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/(^-|-$)/g, "");
}

// Creates or updates every category in CATEGORY_TREE. Categories not in the tree
// are left as they are. Returns name -> id for the categories it touched.
export async function syncCategoryTree(prisma: PrismaClient): Promise<Map<string, string>> {
  const ids = new Map<string, string>();

  async function upsert(name: string, sortOrder: number, parentId: string | null) {
    const existing = await prisma.category.findUnique({
      where: { name },
      include: { _count: { select: { children: true } } },
    });
    if (existing) {
      // A category that has its own subcategories can't become a subcategory.
      const canReparent = !parentId || existing._count.children === 0;
      if (!canReparent) {
        console.warn(`  ! "${name}" has its own subcategories; left at the top level`);
      }
      const updated = await prisma.category.update({
        where: { id: existing.id },
        data: { sortOrder, ...(canReparent ? { parentId } : {}) },
      });
      return updated.id;
    }

    let slug = slugify(name);
    if (await prisma.category.findUnique({ where: { slug } })) slug = `${slug}-${Date.now().toString(36)}`;
    const created = await prisma.category.create({ data: { name, slug, sortOrder, parentId } });
    console.log(`  + ${parentId ? "  " : ""}${name}`);
    return created.id;
  }

  for (let i = 0; i < CATEGORY_TREE.length; i++) {
    const dept = CATEGORY_TREE[i];
    const deptId = await upsert(dept.name, i, null);
    ids.set(dept.name, deptId);
    for (let j = 0; j < dept.children.length; j++) {
      const name = dept.children[j];
      ids.set(name, await upsert(name, j, deptId));
    }
  }
  return ids;
}

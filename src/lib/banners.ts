// Homepage banners: one per headline department. Each links to its category
// (slugs come from prisma/category-tree.ts) and has a built-in illustration
// that admin-uploaded photos for the same slot replace.
export const BANNER_SLIDES = [
  {
    slot: 1 as const,
    title: "Grocery",
    subtitle: "Rice, oils, dairy, snacks & pantry staples in bulk",
    categorySlug: "grocery",
    from: "from-emerald-600",
    to: "to-emerald-800",
    defaultImage: "/banners/grocery.svg",
  },
  {
    slot: 2 as const,
    title: "Clothing & Fashion",
    subtitle: "Men's, women's & kids' wear, footwear and bags",
    categorySlug: "clothing-and-fashion",
    from: "from-fuchsia-600",
    to: "to-fuchsia-800",
    defaultImage: "/banners/clothing.svg",
  },
  {
    slot: 3 as const,
    title: "Electronics",
    subtitle: "Phones, laptops, appliances, lighting & power",
    categorySlug: "electronics",
    from: "from-indigo-600",
    to: "to-indigo-800",
    defaultImage: "/banners/electronics.svg",
  },
  {
    slot: 4 as const,
    title: "Home & Household",
    subtitle: "Cleaning, laundry, tissues & everyday essentials",
    categorySlug: "household-and-cleaning",
    from: "from-teal-600",
    to: "to-teal-800",
    defaultImage: "/banners/household.svg",
  },
];

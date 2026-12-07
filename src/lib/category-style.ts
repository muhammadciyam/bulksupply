import {
  Baby,
  Bath,
  Cherry,
  Coffee,
  Cookie,
  Croissant,
  CupSoda,
  Droplets,
  Leaf,
  Milk,
  ShoppingBasket,
  Soup,
  SprayCan,
  Wheat,
  type LucideIcon,
} from "lucide-react";

// Categories have no images, so each gets an icon + soft colour picked from
// keywords in its name. New categories fall back to a basket in neutral grey.
// Class strings are written out in full so Tailwind can see them.
export type CategoryStyle = {
  Icon: LucideIcon;
  /** soft background + icon colour, for the icon chip */
  chip: string;
};

const RULES: { match: RegExp; style: CategoryStyle }[] = [
  { match: /dairy|milk|cheese|yog/i, style: { Icon: Milk, chip: "bg-sky-50 text-sky-600" } },
  { match: /tea/i, style: { Icon: Leaf, chip: "bg-emerald-50 text-emerald-600" } },
  { match: /coffee|instant/i, style: { Icon: Coffee, chip: "bg-amber-50 text-amber-700" } },
  { match: /beverage|drink|juice|water|soda/i, style: { Icon: CupSoda, chip: "bg-cyan-50 text-cyan-600" } },
  { match: /date|dried|fruit|nut/i, style: { Icon: Cherry, chip: "bg-rose-50 text-rose-600" } },
  { match: /grain|cereal|spread|rice|flour/i, style: { Icon: Wheat, chip: "bg-yellow-50 text-yellow-700" } },
  { match: /confection|snack|sweet|candy|biscuit|chocolate/i, style: { Icon: Cookie, chip: "bg-orange-50 text-orange-600" } },
  { match: /can(ned)?\b|tin/i, style: { Icon: Soup, chip: "bg-red-50 text-red-600" } },
  { match: /cook|bak/i, style: { Icon: Croissant, chip: "bg-amber-50 text-amber-600" } },
  { match: /sauce|oil|condiment/i, style: { Icon: Droplets, chip: "bg-lime-50 text-lime-700" } },
  { match: /wipe|diaper|baby/i, style: { Icon: Baby, chip: "bg-violet-50 text-violet-600" } },
  { match: /personal|care|bath|soap|beauty|hygiene/i, style: { Icon: Bath, chip: "bg-pink-50 text-pink-600" } },
  { match: /household|clean|laundry|detergent|home/i, style: { Icon: SprayCan, chip: "bg-teal-50 text-teal-600" } },
];

const FALLBACK: CategoryStyle = { Icon: ShoppingBasket, chip: "bg-gray-100 text-gray-500" };

export function categoryStyle(name: string): CategoryStyle {
  return RULES.find((r) => r.match.test(name))?.style ?? FALLBACK;
}

import {
  Apple,
  Archive,
  Backpack,
  Baby,
  BatteryCharging,
  Bath,
  Briefcase,
  BedDouble,
  Bug,
  Cherry,
  Coffee,
  Cookie,
  CookingPot,
  Croissant,
  CupSoda,
  Droplets,
  Fish,
  Flame,
  Footprints,
  Hammer,
  Headphones,
  HeartPulse,
  Lamp,
  Laptop,
  Leaf,
  Lightbulb,
  Microwave,
  Moon,
  Milk,
  Package,
  Paintbrush,
  Pencil,
  Plug,
  Printer,
  Puzzle,
  Refrigerator,
  Scissors,
  Scroll,
  Shirt,
  ShowerHead,
  ShoppingBag,
  ShoppingBasket,
  Smartphone,
  Smile,
  Snowflake,
  Soup,
  Sparkles,
  SprayCan,
  Trash2,
  Tv,
  UtensilsCrossed,
  WashingMachine,
  Wheat,
  Wrench,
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

// First match wins, so the more specific rules come first.
const RULES: { match: RegExp; style: CategoryStyle }[] = [
  // Electronics
  { match: /mobile access|headphone|earphone/i, style: { Icon: Headphones, chip: "bg-violet-50 text-violet-600" } },
  { match: /mobile|phone|tablet/i, style: { Icon: Smartphone, chip: "bg-indigo-50 text-indigo-600" } },
  { match: /computer|laptop/i, style: { Icon: Laptop, chip: "bg-slate-100 text-slate-700" } },
  { match: /\btv\b|audio|speaker/i, style: { Icon: Tv, chip: "bg-indigo-50 text-indigo-600" } },
  { match: /kitchen appliance|microwave|oven/i, style: { Icon: Microwave, chip: "bg-orange-50 text-orange-600" } },
  { match: /appliance/i, style: { Icon: Refrigerator, chip: "bg-blue-50 text-blue-600" } },
  { match: /lighting|electrical|bulb/i, style: { Icon: Lightbulb, chip: "bg-yellow-50 text-yellow-600" } },
  { match: /batter|power/i, style: { Icon: BatteryCharging, chip: "bg-green-50 text-green-600" } },
  { match: /electronic/i, style: { Icon: Plug, chip: "bg-blue-50 text-blue-600" } },
  // Clothing & fashion
  { match: /foot|shoe/i, style: { Icon: Footprints, chip: "bg-stone-100 text-stone-700" } },
  { match: /innerwear|sleepwear|nightwear|lingerie/i, style: { Icon: Moon, chip: "bg-indigo-50 text-indigo-500" } },
  { match: /uniform|workwear/i, style: { Icon: Briefcase, chip: "bg-slate-100 text-slate-700" } },
  { match: /cloth|fashion|wear|apparel/i, style: { Icon: Shirt, chip: "bg-fuchsia-50 text-fuchsia-600" } },
  { match: /garbage|trash|\bbins?\b/i, style: { Icon: Trash2, chip: "bg-zinc-100 text-zinc-600" } },
  // Packaging (before bags and containers)
  { match: /disposable|packag|garbage|wrap/i, style: { Icon: Package, chip: "bg-stone-100 text-stone-600" } },
  { match: /bag|accessor/i, style: { Icon: ShoppingBag, chip: "bg-fuchsia-50 text-fuchsia-600" } },
  { match: /toy|game/i, style: { Icon: Puzzle, chip: "bg-purple-50 text-purple-600" } },
  // Home & kitchen
  { match: /cookware|kitchen|dinner|glassware|utensil/i, style: { Icon: CookingPot, chip: "bg-orange-50 text-orange-700" } },
  { match: /storage|container/i, style: { Icon: Archive, chip: "bg-slate-100 text-slate-600" } },
  { match: /bed|linen/i, style: { Icon: BedDouble, chip: "bg-indigo-50 text-indigo-500" } },
  { match: /d[eé]cor|furnish/i, style: { Icon: Lamp, chip: "bg-amber-50 text-amber-600" } },
  { match: /tissue/i, style: { Icon: Scroll, chip: "bg-teal-50 text-teal-600" } },
  // Stationery & office
  { match: /school/i, style: { Icon: Backpack, chip: "bg-blue-50 text-blue-600" } },
  { match: /stationer/i, style: { Icon: Pencil, chip: "bg-blue-50 text-blue-600" } },
  { match: /office|paper|print/i, style: { Icon: Printer, chip: "bg-slate-100 text-slate-600" } },
  // Hardware
  { match: /paint/i, style: { Icon: Paintbrush, chip: "bg-rose-50 text-rose-600" } },
  { match: /fish|marine|boat/i, style: { Icon: Fish, chip: "bg-cyan-50 text-cyan-700" } },
  { match: /plumb|fitting/i, style: { Icon: ShowerHead, chip: "bg-sky-50 text-sky-600" } },
  { match: /hand tool|hammer/i, style: { Icon: Hammer, chip: "bg-zinc-100 text-zinc-700" } },
  { match: /hardware|tool/i, style: { Icon: Wrench, chip: "bg-zinc-100 text-zinc-700" } },
  // Grocery extras
  { match: /grocer/i, style: { Icon: ShoppingBasket, chip: "bg-green-50 text-green-600" } },
  { match: /frozen/i, style: { Icon: Snowflake, chip: "bg-sky-50 text-sky-500" } },
  { match: /spice|season/i, style: { Icon: Flame, chip: "bg-red-50 text-red-600" } },
  { match: /noodle|pasta/i, style: { Icon: UtensilsCrossed, chip: "bg-yellow-50 text-yellow-700" } },
  // Health & beauty
  { match: /hair/i, style: { Icon: Scissors, chip: "bg-pink-50 text-pink-600" } },
  { match: /skin/i, style: { Icon: Sparkles, chip: "bg-pink-50 text-pink-500" } },
  { match: /oral|tooth|dental/i, style: { Icon: Smile, chip: "bg-sky-50 text-sky-600" } },
  { match: /health|first aid|medic|pharma/i, style: { Icon: HeartPulse, chip: "bg-red-50 text-red-500" } },
  { match: /pest|insect/i, style: { Icon: Bug, chip: "bg-lime-50 text-lime-700" } },
  // Original grocery / household rules
  { match: /laundry|washing/i, style: { Icon: WashingMachine, chip: "bg-sky-50 text-sky-600" } },
  { match: /baby food/i, style: { Icon: Apple, chip: "bg-rose-50 text-rose-500" } },
  { match: /dairy|milk|cheese|yog/i, style: { Icon: Milk, chip: "bg-sky-50 text-sky-600" } },
  { match: /tea/i, style: { Icon: Leaf, chip: "bg-emerald-50 text-emerald-600" } },
  { match: /coffee|instant/i, style: { Icon: Coffee, chip: "bg-amber-50 text-amber-700" } },
  { match: /beverage|drink|juice|water|soda/i, style: { Icon: CupSoda, chip: "bg-cyan-50 text-cyan-600" } },
  { match: /date|dried|fruit|nut/i, style: { Icon: Cherry, chip: "bg-rose-50 text-rose-600" } },
  { match: /grain|cereal|spread|rice|flour/i, style: { Icon: Wheat, chip: "bg-yellow-50 text-yellow-700" } },
  { match: /confection|snack|sweet|candy|biscuit|chocolate/i, style: { Icon: Cookie, chip: "bg-orange-50 text-orange-600" } },
  { match: /\bcan(ned)?\b|\btin\b/i, style: { Icon: Soup, chip: "bg-red-50 text-red-600" } },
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

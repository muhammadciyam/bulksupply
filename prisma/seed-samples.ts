// Adds sample products to the catalog so empty categories have something to show.
// Safe to run more than once: products are matched by SKU and existing ones are left alone.
//   npm run seed:samples
import { PrismaClient, StockStatus } from "@prisma/client";
import { slugify } from "./category-tree";

const prisma = new PrismaClient();
const GST = 8;

type Unit = { label: string; packSize: string; price: number; cost: number; gst?: boolean; isDefault?: boolean };
type Sample = { sku: string; name: string; category: string; description?: string; units: Unit[]; qty: number; threshold?: number; status?: StockStatus };

const samples: Sample[] = [
  // Grocery
  { sku: "RF-101", name: "Golden Grain Basmati Rice 5kg", category: "Rice, Flour & Pulses", description: "Long-grain aged basmati rice.", units: [{ label: "Bag", packSize: "1 X 5KG", price: 165, cost: 140 }, { label: "Bale", packSize: "4 X 5KG", price: 640, cost: 548 }], qty: 120 },
  { sku: "RF-102", name: "Sunfield All Purpose Flour 1kg", category: "Rice, Flour & Pulses", units: [{ label: "Carton", packSize: "10 X 1KG", price: 230, cost: 195 }], qty: 60 },
  { sku: "RF-103", name: "Harvest Red Lentils (Masoor Dal) 1kg", category: "Rice, Flour & Pulses", units: [{ label: "Carton", packSize: "12 X 1KG", price: 420, cost: 360 }], qty: 35 },
  { sku: "NP-101", name: "QuickBite Instant Noodles Chicken 70g", category: "Noodles & Pasta", units: [{ label: "Carton", packSize: "40 X 70G", price: 260, cost: 215, gst: true }], qty: 90 },
  { sku: "NP-102", name: "Bella Spaghetti 500g", category: "Noodles & Pasta", units: [{ label: "Carton", packSize: "20 X 500G", price: 380, cost: 320, gst: true }], qty: 40 },
  { sku: "SP-101", name: "Spice Garden Curry Powder 250g", category: "Spices & Seasonings", units: [{ label: "Carton", packSize: "24 X 250G", price: 540, cost: 455, gst: true }], qty: 25 },
  { sku: "SP-102", name: "Spice Garden Chilli Powder 100g", category: "Spices & Seasonings", units: [{ label: "Dozen", packSize: "12 X 100G", price: 150, cost: 122, gst: true }], qty: 8, status: StockStatus.LOW_STOCK },
  { sku: "SO-101", name: "Sunbright Vegetable Oil 2ltr", category: "Sauces & Oils", units: [{ label: "Carton", packSize: "6 X 2LTR", price: 395, cost: 340, gst: true }], qty: 45 },
  { sku: "SO-102", name: "Redvine Tomato Ketchup 500g", category: "Sauces & Oils", units: [{ label: "Carton", packSize: "12 X 500G", price: 310, cost: 258, gst: true }], qty: 30 },
  { sku: "CN-101", name: "Ocean Catch Tuna Chunks in Brine 185g", category: "Canned Foods", units: [{ label: "Carton", packSize: "48 X 185G", price: 960, cost: 820, gst: true }], qty: 22 },
  { sku: "CN-102", name: "Farmhouse Baked Beans 415g", category: "Canned Foods", units: [{ label: "Carton", packSize: "24 X 415G", price: 450, cost: 380, gst: true }], qty: 28 },
  { sku: "BV-101", name: "Crystal Spring Mineral Water 500ml", category: "Beverages", units: [{ label: "Pack", packSize: "24 X 500ML", price: 95, cost: 72, gst: true, isDefault: true }, { label: "Pallet", packSize: "70 PACKS", price: 6300, cost: 5040, gst: true }], qty: 300, threshold: 50 },
  { sku: "BV-102", name: "Tropica Mango Juice 1ltr", category: "Beverages", units: [{ label: "Carton", packSize: "12 X 1LTR", price: 330, cost: 275, gst: true }], qty: 48 },
  { sku: "BV-103", name: "Fizzup Cola Can 330ml", category: "Beverages", units: [{ label: "Carton", packSize: "24 X 330ML", price: 210, cost: 168, gst: true }], qty: 75 },
  { sku: "CS-101", name: "Crunchy Potato Chips Salted 50g", category: "Confectionaries & Snacks", units: [{ label: "Carton", packSize: "36 X 50G", price: 400, cost: 330, gst: true }], qty: 40 },
  { sku: "CS-102", name: "Choco Delight Wafer Bars 25g", category: "Confectionaries & Snacks", units: [{ label: "Box", packSize: "24 X 25G", price: 120, cost: 95, gst: true }], qty: 0, status: StockStatus.OUT_OF_STOCK },
  { sku: "FF-101", name: "Frosty Chicken Nuggets 1kg", category: "Frozen Foods", units: [{ label: "Carton", packSize: "10 X 1KG", price: 1150, cost: 980, gst: true }], qty: 15 },
  { sku: "FF-102", name: "Frosty French Fries 2.5kg", category: "Frozen Foods", units: [{ label: "Carton", packSize: "4 X 2.5KG", price: 560, cost: 470, gst: true }], qty: 18 },
  { sku: "CB-101", name: "Sweetleaf White Sugar 1kg", category: "Cooking & Baking", units: [{ label: "Bale", packSize: "10 X 1KG", price: 185, cost: 160 }], qty: 70 },
  { sku: "CB-102", name: "Rise Up Baking Powder 100g", category: "Cooking & Baking", units: [{ label: "Dozen", packSize: "12 X 100G", price: 115, cost: 92, gst: true }], qty: 20 },
  { sku: "DR-101", name: "Golden Milk Powder Full Cream 400g", category: "Dairy", units: [{ label: "Carton", packSize: "24 X 400G", price: 1480, cost: 1290 }], qty: 12, threshold: 8 },

  // Health & Beauty
  { sku: "HC-101", name: "Silkara Shampoo Anti-Dandruff 400ml", category: "Hair Care", units: [{ label: "Carton", packSize: "12 X 400ML", price: 690, cost: 575, gst: true }], qty: 26 },
  { sku: "HC-102", name: "Silkara Coconut Hair Oil 200ml", category: "Hair Care", units: [{ label: "Dozen", packSize: "12 X 200ML", price: 360, cost: 295, gst: true }], qty: 33 },
  { sku: "SC-101", name: "Glowell Aloe Vera Body Lotion 400ml", category: "Skin Care", units: [{ label: "Carton", packSize: "12 X 400ML", price: 780, cost: 650, gst: true }], qty: 14 },
  { sku: "SC-102", name: "Glowell Sunscreen SPF 50 100ml", category: "Skin Care", units: [{ label: "Dozen", packSize: "12 X 100ML", price: 900, cost: 760, gst: true }], qty: 6, status: StockStatus.LOW_STOCK },
  { sku: "OC-101", name: "SunSmile Toothbrush Medium (Twin Pack)", category: "Oral Care", units: [{ label: "Box", packSize: "12 X 2'S", price: 210, cost: 168, gst: true }], qty: 40 },
  { sku: "OC-102", name: "SunSmile Mouthwash Mint 250ml", category: "Oral Care", units: [{ label: "Dozen", packSize: "12 X 250ML", price: 450, cost: 372, gst: true }], qty: 19 },
  { sku: "FA-101", name: "CareFirst Adhesive Bandages (100's)", category: "Health & First Aid", units: [{ label: "Box", packSize: "10 X 100'S", price: 330, cost: 270, gst: true }], qty: 24 },
  { sku: "FA-102", name: "CareFirst Hand Sanitizer 500ml", category: "Health & First Aid", units: [{ label: "Carton", packSize: "12 X 500ML", price: 480, cost: 395, gst: true }], qty: 30 },

  // Baby & Kids
  { sku: "BF-101", name: "Little Sprout Rice Cereal 200g", category: "Baby Food", units: [{ label: "Carton", packSize: "12 X 200G", price: 540, cost: 455 }], qty: 16 },
  { sku: "BC-101", name: "Little Sprout Baby Shampoo 200ml", category: "Baby Care", units: [{ label: "Dozen", packSize: "12 X 200ML", price: 420, cost: 350, gst: true }], qty: 21 },
  { sku: "BC-102", name: "Comfy Baby Diapers Medium (40's)", category: "Wipes & Diapers", units: [{ label: "Carton", packSize: "4 X 40'S", price: 720, cost: 610, gst: true }], qty: 27 },
  { sku: "TG-101", name: "Brainy Blocks Building Set 100 pcs", category: "Toys & Games", units: [{ label: "Each", packSize: "", price: 185, cost: 140, gst: true }], qty: 12 },

  // Household & Cleaning
  { sku: "LD-101", name: "SoftClean Washing Powder 2kg", category: "Laundry", units: [{ label: "Carton", packSize: "6 X 2KG", price: 520, cost: 438, gst: true }], qty: 36 },
  { sku: "LD-102", name: "SoftClean Fabric Softener Lavender 1ltr", category: "Laundry", units: [{ label: "Carton", packSize: "12 X 1LTR", price: 430, cost: 360, gst: true }], qty: 22 },
  { sku: "CL-101", name: "Sparkle Dishwashing Liquid Lemon 750ml", category: "Cleaning Supplies", units: [{ label: "Carton", packSize: "12 X 750ML", price: 340, cost: 282, gst: true }], qty: 44 },
  { sku: "CL-102", name: "Sparkle Floor Cleaner Pine 1ltr", category: "Cleaning Supplies", units: [{ label: "Carton", packSize: "12 X 1LTR", price: 370, cost: 305, gst: true }], qty: 31 },
  { sku: "TP-101", name: "Cloudsoft Toilet Rolls 2-Ply (10's)", category: "Tissue & Paper Rolls", units: [{ label: "Bale", packSize: "6 X 10 ROLLS", price: 390, cost: 325, gst: true }], qty: 50 },
  { sku: "TP-102", name: "Cloudsoft Facial Tissue Box (150 sheets)", category: "Tissue & Paper Rolls", units: [{ label: "Carton", packSize: "36 BOXES", price: 610, cost: 510, gst: true }], qty: 18 },
  { sku: "GB-101", name: "TuffBag Garbage Bags Large (30's)", category: "Garbage Bags", units: [{ label: "Carton", packSize: "20 ROLLS", price: 450, cost: 370, gst: true }], qty: 26 },
  { sku: "PE-101", name: "BugAway Insect Spray 400ml", category: "Pest Control", units: [{ label: "Carton", packSize: "12 X 400ML", price: 560, cost: 465, gst: true }], qty: 9, status: StockStatus.LOW_STOCK },

  // Packaging & Disposables
  { sku: "DC-101", name: "EcoServe Paper Cups 8oz (50's)", category: "Disposable Cups & Plates", units: [{ label: "Carton", packSize: "20 X 50'S", price: 380, cost: 310, gst: true }], qty: 40 },
  { sku: "DC-102", name: "EcoServe Foam Plates 9 inch (25's)", category: "Disposable Cups & Plates", units: [{ label: "Carton", packSize: "40 X 25'S", price: 520, cost: 430, gst: true }], qty: 25 },
  { sku: "FP-101", name: "WrapPro Cling Film 30cm x 300m", category: "Food Packaging & Wraps", units: [{ label: "Roll", packSize: "1 ROLL", price: 145, cost: 115, gst: true }], qty: 30 },
  { sku: "FP-102", name: "WrapPro Aluminium Foil Containers (50's)", category: "Food Packaging & Wraps", units: [{ label: "Carton", packSize: "10 X 50'S", price: 610, cost: 505, gst: true }], qty: 17 },

  // Home & Kitchen
  { sku: "CW-101", name: "ChefMate Non-Stick Frying Pan 26cm", category: "Cookware", units: [{ label: "Each", packSize: "", price: 260, cost: 195, gst: true }], qty: 14 },
  { sku: "SC-201", name: "KeepFresh Food Containers Set (5 pcs)", category: "Storage & Containers", units: [{ label: "Set", packSize: "5 PCS", price: 145, cost: 105, gst: true }], qty: 20 },
  { sku: "KA-101", name: "Breezo Electric Kettle 1.7ltr", category: "Kitchen Appliances", units: [{ label: "Each", packSize: "", price: 395, cost: 300, gst: true }], qty: 10, threshold: 4 },

  // Electronics & Hardware
  { sku: "BP-101", name: "PowerMax AA Alkaline Batteries (4's)", category: "Batteries & Power", units: [{ label: "Box", packSize: "12 X 4'S", price: 420, cost: 340, gst: true }], qty: 35 },
  { sku: "LE-101", name: "BrightLite LED Bulb 12W (Cool White)", category: "Lighting & Electrical", units: [{ label: "Box", packSize: "10 BULBS", price: 350, cost: 280, gst: true }], qty: 28 },
  { sku: "MA-101", name: "ChargeIt USB-C Fast Charging Cable 1m", category: "Mobile Accessories", units: [{ label: "Pack", packSize: "10 PCS", price: 450, cost: 340, gst: true }], qty: 16 },
  { sku: "HT-101", name: "ToolPro Screwdriver Set (6 pcs)", category: "Hand Tools", units: [{ label: "Set", packSize: "6 PCS", price: 175, cost: 130, gst: true }], qty: 11 },

  // Stationery & Office
  { sku: "PP-101", name: "PrintRight A4 Copy Paper 80gsm", category: "Paper & Printing", units: [{ label: "Ream", packSize: "500 SHEETS", price: 78, cost: 64, gst: true, isDefault: true }, { label: "Box", packSize: "5 REAMS", price: 380, cost: 315, gst: true }], qty: 150, threshold: 30 },
  { sku: "SS-101", name: "WriteWell Ballpoint Pens Blue (50's)", category: "School Supplies", units: [{ label: "Box", packSize: "50 PENS", price: 125, cost: 95, gst: true }], qty: 32 },
  { sku: "SS-102", name: "WriteWell Exercise Books 80 pages", category: "School Supplies", units: [{ label: "Pack", packSize: "10 BOOKS", price: 90, cost: 68, gst: true }], qty: 45 },
];

const round2 = (n: number) => Math.round(n * 100) / 100;

async function main() {
  // Read the existing categories only, so category order set in admin is left alone.
  const categories = await prisma.category.findMany({ select: { id: true, name: true } });
  const categoryMap = new Map(categories.map((c) => [c.name, c.id]));
  let added = 0;
  let skipped = 0;

  for (const s of samples) {
    const categoryId = categoryMap.get(s.category);
    if (!categoryId) {
      console.warn(`No category "${s.category}", skipped ${s.sku}`);
      continue;
    }
    if (await prisma.product.findUnique({ where: { sku: s.sku }, select: { id: true } })) {
      skipped++;
      continue;
    }

    const status = s.status ?? (s.qty === 0 ? StockStatus.OUT_OF_STOCK : StockStatus.IN_STOCK);
    await prisma.product.create({
      data: {
        sku: s.sku,
        name: s.name,
        slug: `${slugify(s.name)}-${s.sku.toLowerCase()}`,
        description: s.description,
        categoryId,
        stockStatus: status,
        units: {
          create: s.units.map((u, i) => ({
            label: u.label,
            packSize: u.packSize,
            price: u.price,
            isDefault: u.isDefault ?? i === 0,
            gstApplicable: !!u.gst,
            gstRate: u.gst ? GST : null,
            priceExGst: u.gst ? round2(u.price / (1 + GST / 100)) : null,
            costPrice: u.cost,
            costPriceIncGst: u.gst ? round2(u.cost * (1 + GST / 100)) : null,
          })),
        },
        inventory: { create: { quantityOnHand: s.qty, lowStockThreshold: s.threshold ?? 10 } },
      },
    });
    added++;
  }

  console.log(`Sample products: ${added} added, ${skipped} already there.`);
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());

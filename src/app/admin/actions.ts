"use server";

import { revalidatePath, updateTag } from "next/cache";
import { redirect } from "next/navigation";
import { after } from "next/server";
import { siteUrl } from "@/lib/email";
import { sendOrderStatusEmail } from "@/lib/order-emails";
import bcrypt from "bcryptjs";
import { auth } from "@/auth";
import { prisma } from "@/lib/prisma";
import { saveUploadedImage, saveImageFile, saveImageFromUrl, removeUploadedImage } from "@/lib/image-upload";
import { startVideoUpload, isOwnVideoUrl, removeVideo } from "@/lib/video-upload";
import { isThemeColor } from "@/lib/theme";
import { restoreVariantStock } from "@/lib/variant-stock";
import { isSuperAdmin } from "@/lib/super-admin";
import { normalizePhone } from "@/lib/checkout-contact";
import { isTaxMode, orderTotal } from "@/lib/tax";
import { getTaxSettings } from "@/lib/cached-data";
import { PaypalError, refundPaypalCapture } from "@/lib/paypal";
import { parsePaypalEmail, parsePaypalMeName } from "@/lib/paypal-config";
import { StockStatus, OrderStatus, Role, AccountStatus, Prisma } from "@prisma/client";
import {
  isStaffRole,
  canSetOrderStatus,
  canAssignDelivery,
  canManageCatalog,
  canVerifyPayment,
  canApprovePurchaseInvoice,
  ROLE_LABELS,
  type StaffRole,
} from "@/lib/roles";

async function requireAdmin() {
  const session = await auth();
  if (!session?.user || session.user.role !== "ADMIN") {
    redirect("/admin/login");
  }
  return session;
}

async function requireCatalogManager() {
  const session = await auth();
  if (!session?.user || !canManageCatalog(session.user.role)) {
    redirect("/admin/login");
  }
  return session;
}

async function requireStaff() {
  const session = await auth();
  if (!session?.user || !isStaffRole(session.user.role)) {
    redirect("/admin/login");
  }
  return session;
}

async function requirePaymentVerifier() {
  const session = await auth();
  if (!session?.user || !canVerifyPayment(session.user.role)) {
    redirect("/admin/login");
  }
  return session;
}

async function getPaymentDeadlineDays() {
  const settings = await prisma.appSettings.upsert({
    where: { id: "singleton" },
    create: { id: "singleton" },
    update: {},
  });
  return settings.paymentDeadlineDays;
}

// The single, shop-wide GST rate — set once in Settings and applied
// everywhere GST calculations happen (product pricing, purchase invoices),
// rather than being typed in ad-hoc on every form.
export async function getGstPercent() {
  const settings = await prisma.appSettings.upsert({
    where: { id: "singleton" },
    create: { id: "singleton" },
    update: {},
  });
  return settings.gstPercent;
}

// The shop's own identity — shown on the header of customer invoices. Kept
// separate from PurchaseInvoice.gstNumber, which records a *supplier's* GST
// number on incoming stock purchases, not the shop's own.
export async function getBusinessDetails() {
  const settings = await prisma.appSettings.upsert({
    where: { id: "singleton" },
    create: { id: "singleton" },
    update: {},
  });
  return {
    businessName: settings.businessName,
    businessAddress: settings.businessAddress,
    businessPhone: settings.businessPhone,
    businessEmail: settings.businessEmail,
    businessGstNo: settings.businessGstNo,
  };
}

function slugify(s: string) {
  return s
    .toLowerCase()
    .replace(/&/g, "and")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/(^-|-$)/g, "");
}

// Adds every newly selected file (multi-select) and/or pasted URL as new
// ProductImage rows — this only ever adds to a product's gallery, existing
// images are removed individually via removeProductImage. Returns the rows
// that were added so callers can reflect them immediately in the UI.
async function addProductImages(productId: string, formData: FormData) {
  // Optional per-photo details sent alongside the files (same order) by the
  // new-product form, so each photo can be named/priced before first save.
  const metaLabels = formData.getAll("newImgLabel").map(String);
  const metaPrices = formData.getAll("newImgPrice").map(String);
  const metaOutOfStock = formData.getAll("newImgOutOfStock").map(String);
  const metaStock = formData.getAll("newImgStock").map(String);
  const files = formData
    .getAll("imageFile")
    .map((f, i) => {
      const priceRaw = metaPrices[i]?.trim() ?? "";
      const price = priceRaw ? Number(priceRaw) : null;
      return {
        file: f,
        meta: {
          label: metaLabels[i]?.trim() || null,
          price: price != null && Number.isFinite(price) && price >= 0 ? price : null,
          outOfStock: metaOutOfStock[i] === "1",
          stockQty: parseStockQty(metaStock[i]),
        },
      };
    })
    .filter((x): x is { file: File; meta: typeof x.meta } => x.file instanceof File && x.file.size > 0);
  const url = String(formData.get("imageUrl") ?? "").trim();
  const added: { id: string; imageUrl: string }[] = [];

  const last = await prisma.productImage.findFirst({ where: { productId }, orderBy: { sortOrder: "desc" } });
  let nextOrder = (last?.sortOrder ?? -1) + 1;

  for (const { file, meta } of files) {
    const row = await prisma.productImage.create({
      data: { productId, imageUrl: "", sortOrder: nextOrder++, ...meta },
    });
    try {
      const imageUrl = await saveImageFile("products", row.id, file);
      const updated = await prisma.productImage.update({ where: { id: row.id }, data: { imageUrl } });
      added.push({ id: updated.id, imageUrl: updated.imageUrl });
    } catch (err) {
      await prisma.productImage.delete({ where: { id: row.id } }).catch(() => {});
      throw err;
    }
  }

  if (url) {
    const row = await prisma.productImage.create({ data: { productId, imageUrl: "", sortOrder: nextOrder++ } });
    try {
      const imageUrl = await saveImageFromUrl("products", row.id, url);
      const updated = await prisma.productImage.update({ where: { id: row.id }, data: { imageUrl } });
      added.push({ id: updated.id, imageUrl: updated.imageUrl });
    } catch (err) {
      await prisma.productImage.delete({ where: { id: row.id } }).catch(() => {});
      throw err;
    }
  }

  return added;
}

// Instant version used by the "Add" button in the product edit form — adds
// images to an existing product right away, independent of the surrounding
// form's Save button.
// Returns { error } rather than throwing: production builds hide thrown
// Server Action messages, and the admin needs to see why an upload failed.
export async function addProductImagesToProduct(
  productId: string,
  formData: FormData
): Promise<{ added: { id: string; imageUrl: string }[] } | { error: string }> {
  await requireCatalogManager();
  let added;
  try {
    added = await addProductImages(productId, formData);
  } catch (err) {
    return { error: err instanceof Error ? err.message : "Could not add that image" };
  }
  revalidatePath("/admin/products");
  revalidatePath(`/admin/products/${productId}`);
  revalidatePath("/");
  updateTag("products");
  return { added };
}

const SKU_PATTERN = /^([A-Z]{2,4})-(\d+)$/;
const SKU_STOP_WORDS = new Set(["and", "or", "the", "of", "others"]);

// Two-letter prefix from a category name: initials of the first two words
// ("Personal Care" -> PC, "Wipes & Diapers" -> WD), or for a single word its
// first letter plus the next consonant ("Dairy" -> DR, "Tea" -> TE).
function skuPrefixFromName(name: string): string {
  const words = name
    .toUpperCase()
    .split(/[^A-Z]+/)
    .filter((w) => w && !SKU_STOP_WORDS.has(w.toLowerCase()));
  if (words.length >= 2) return words[0][0] + words[1][0];
  const word = words[0] ?? "PR";
  const consonant = word.slice(1).match(/[^AEIOU]/)?.[0];
  return (word[0] + (consonant ?? word[1] ?? "X")).slice(0, 2);
}

// Next SKU for a category, matching the existing style (e.g. PC-005): reuse
// the prefix the category's products already use, then take the next number
// after the highest SKU with that prefix.
async function generateSku(categoryId: string): Promise<string> {
  const category = await prisma.category.findUnique({
    where: { id: categoryId },
    select: { name: true, products: { select: { sku: true } } },
  });
  const counts = new Map<string, number>();
  for (const { sku } of category?.products ?? []) {
    const prefix = sku.match(SKU_PATTERN)?.[1];
    if (prefix) counts.set(prefix, (counts.get(prefix) ?? 0) + 1);
  }
  const prefix =
    [...counts].sort((a, b) => b[1] - a[1])[0]?.[0] ?? skuPrefixFromName(category?.name ?? "");

  const existing = await prisma.product.findMany({
    where: { sku: { startsWith: `${prefix}-` } },
    select: { sku: true },
  });
  const max = existing.reduce((m, { sku }) => {
    const match = sku.match(SKU_PATTERN);
    return match && match[1] === prefix ? Math.max(m, Number(match[2])) : m;
  }, 0);
  return `${prefix}-${String(max + 1).padStart(3, "0")}`;
}

// Step 1 of a product video upload: the browser asks for a signed URL, then
// uploads the file straight to storage. The resulting public URL is sent back
// in the product form's "videoUrl" field and saved on Save.
export async function startProductVideoUpload(contentType: string) {
  await requireCatalogManager();
  return startVideoUpload(contentType);
}

// Reads the form's "videoUrl" field: empty means no video; anything else
// must be a file in our own video folder.
function readVideoUrl(formData: FormData): string | null {
  const url = String(formData.get("videoUrl") ?? "").trim();
  if (!url) return null;
  if (!isOwnVideoUrl(url)) throw new Error("Invalid video");
  return url;
}

// Saves the per-photo variant fields (name, price override, out of stock)
// edited alongside each image tile in ProductForm.
// Blank = stock not tracked for this photo (null); otherwise a whole number ≥ 0.
function parseStockQty(raw: string | undefined): number | null {
  const v = raw?.trim() ?? "";
  if (!v) return null;
  const n = Math.floor(Number(v));
  return Number.isFinite(n) && n >= 0 ? n : null;
}

async function updateProductImageVariants(productId: string, formData: FormData) {
  const ids = formData.getAll("imgId") as string[];
  const labels = formData.getAll("imgLabel") as string[];
  const prices = formData.getAll("imgPrice") as string[];
  const stocks = formData.getAll("imgStock") as string[];
  for (let i = 0; i < ids.length; i++) {
    const id = ids[i];
    if (!id) continue;
    const priceRaw = prices[i]?.trim() ?? "";
    const price = priceRaw ? Number(priceRaw) : null;
    await prisma.productImage.updateMany({
      where: { id, productId },
      data: {
        label: labels[i]?.trim() || null,
        price: price != null && Number.isFinite(price) && price >= 0 ? price : null,
        outOfStock: formData.get(`imgOutOfStock_${id}`) === "on",
        stockQty: parseStockQty(stocks[i]),
      },
    });
  }
}

// Price-by-photo products: the unit selling price isn't typed in, it follows
// the lowest photo price, so anything reading the unit price (reports, photos
// left without a price, older code paths) still sees a sensible figure.
async function syncUnitPriceFromPhotos(productId: string) {
  const cheapest = await prisma.productImage.findFirst({
    where: { productId, price: { not: null } },
    orderBy: { price: "asc" },
    select: { price: true },
  });
  if (cheapest?.price == null) return;
  const price = cheapest.price;
  const units = await prisma.productUnit.findMany({ where: { productId }, select: { id: true, gstApplicable: true, gstRate: true } });
  for (const u of units) {
    const rate = u.gstRate ?? 0;
    await prisma.productUnit.update({
      where: { id: u.id },
      data: {
        price,
        priceExGst: u.gstApplicable ? Math.round((price / (1 + rate / 100)) * 100) / 100 : null,
      },
    });
  }
}

// Photo mode needs at least one priced photo, counting both existing photos
// (imgPrice) and ones being added with this save (newImgPrice).
function hasPricedPhoto(formData: FormData) {
  return [...formData.getAll("imgPrice"), ...formData.getAll("newImgPrice")].some((v) => {
    const n = Number(String(v).trim());
    return String(v).trim() !== "" && Number.isFinite(n) && n > 0;
  });
}

// Extra categories (besides the main one) a product is also listed under.
// Replaces the whole set each save; unknown ids and the main category are ignored.
async function saveExtraCategories(productId: string, mainCategoryId: string, formData: FormData) {
  const wanted = [...new Set(formData.getAll("extraCategoryIds").map(String))].filter(
    (id) => id && id !== mainCategoryId,
  );
  const valid = wanted.length
    ? (await prisma.category.findMany({ where: { id: { in: wanted } }, select: { id: true } })).map((c) => c.id)
    : [];
  await prisma.$transaction([
    prisma.productCategory.deleteMany({ where: { productId } }),
    prisma.productCategory.createMany({ data: valid.map((categoryId) => ({ productId, categoryId })) }),
  ]);
}

export async function createProduct(formData: FormData) {
  await requireCatalogManager();
  const gstPercent = await getGstPercent();

  const name = String(formData.get("name") ?? "").trim();
  const sku = String(formData.get("sku") ?? "").trim();
  const categoryId = String(formData.get("categoryId") ?? "");
  const description = String(formData.get("description") ?? "").trim() || null;
  const stockStatus = String(formData.get("stockStatus") ?? "IN_STOCK") as StockStatus;
  const unitLabels = formData.getAll("unitLabel") as string[];
  const unitPackSizes = formData.getAll("unitPackSize") as string[];
  const unitPrices = formData.getAll("unitPrice") as string[];
  const unitCostPrices = formData.getAll("unitCostPrice") as string[];
  const quantityOnHand = Number(formData.get("quantityOnHand") ?? 0);
  const lowStockThreshold = Number(formData.get("lowStockThreshold") ?? 10);
  const videoUrl = readVideoUrl(formData);
  const priceByPhoto = formData.get("priceByPhoto") === "on";

  if (!name || !categoryId) return;
  if (priceByPhoto && !hasPricedPhoto(formData)) {
    throw new Error("Price by photo is on — give at least one photo a price");
  }

  const units = unitLabels
    .map((label, i) => {
      const gstApplicable = formData.get(`unitGstApplicable_${i}`) === "on";
      const priceExGstRaw = String(formData.get(`unitPriceExGst_${i}`) ?? "").trim();
      const costPriceIncGstRaw = String(formData.get(`unitCostPriceIncGst_${i}`) ?? "").trim();
      return {
        label: label.trim() || (priceByPhoto ? "Each" : ""),
        packSize: unitPackSizes[i]?.trim() ?? "",
        price: Number(unitPrices[i] ?? 0),
        gstApplicable,
        priceExGst: gstApplicable && priceExGstRaw ? Number(priceExGstRaw) : null,
        // The rate always comes from the current shop-wide setting, never
        // from the client, so it can't drift from what Settings actually says.
        gstRate: gstApplicable ? gstPercent : null,
        costPrice: unitCostPrices[i]?.trim() ? Number(unitCostPrices[i]) : null,
        costPriceIncGst: gstApplicable && costPriceIncGstRaw ? Number(costPriceIncGstRaw) : null,
        isDefault: i === 0,
      };
    })
    .filter((u) => u.label && u.price >= 0);

  // Blank SKU = generate one. Retry if two products are created at the same
  // moment and both pick the same next number (unique constraint on sku/slug).
  let product;
  for (let attempt = 0; ; attempt++) {
    const finalSku = sku || (await generateSku(categoryId));
    try {
      product = await prisma.product.create({
        data: {
          name,
          sku: finalSku,
          slug: slugify(name) + "-" + finalSku.toLowerCase(),
          categoryId,
          description,
          stockStatus,
          videoUrl,
          priceByPhoto,
          units: { create: units },
          inventory: { create: { quantityOnHand, lowStockThreshold } },
        },
      });
      break;
    } catch (err) {
      const duplicate = err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002";
      if (!duplicate || sku || attempt >= 4) throw err;
    }
  }

  await saveExtraCategories(product.id, categoryId, formData);

  let imageError: string | null = null;
  try {
    await addProductImages(product.id, formData);
  } catch (err) {
    imageError = err instanceof Error ? err.message : "Could not save one or more product images";
  }
  if (priceByPhoto) await syncUnitPriceFromPhotos(product.id);

  revalidatePath("/admin/products");
  revalidatePath("/admin/inventory");
  revalidatePath("/");
  updateTag("products");
  redirect(
    `/admin/products/${product.id}${imageError ? `?imageError=${encodeURIComponent(imageError)}` : ""}`
  );
}

export async function updateProduct(productId: string, formData: FormData) {
  await requireCatalogManager();
  const gstPercent = await getGstPercent();

  const name = String(formData.get("name") ?? "").trim();
  const categoryId = String(formData.get("categoryId") ?? "");
  const description = String(formData.get("description") ?? "").trim() || null;
  const stockStatus = String(formData.get("stockStatus") ?? "IN_STOCK") as StockStatus;
  const videoUrl = readVideoUrl(formData);
  const priceByPhoto = formData.get("priceByPhoto") === "on";
  if (priceByPhoto && !hasPricedPhoto(formData)) {
    throw new Error("Price by photo is on — give at least one photo a price");
  }

  const previous = await prisma.product.findUnique({ where: { id: productId }, select: { videoUrl: true } });
  await prisma.product.update({
    where: { id: productId },
    data: { name, categoryId, description, stockStatus, videoUrl, priceByPhoto },
  });
  await saveExtraCategories(productId, categoryId, formData);
  // Replaced or removed video: delete the old file so it doesn't linger.
  if (previous?.videoUrl && previous.videoUrl !== videoUrl) {
    await removeVideo(previous.videoUrl).catch(() => {});
  }

  await updateProductImageVariants(productId, formData);

  let imageError: string | null = null;
  try {
    await addProductImages(productId, formData);
  } catch (err) {
    imageError = err instanceof Error ? err.message : "Could not save one or more product images";
  }

  const unitIds = formData.getAll("unitId") as string[];
  const unitLabels = formData.getAll("unitLabel") as string[];
  const unitPackSizes = formData.getAll("unitPackSize") as string[];
  const unitPrices = formData.getAll("unitPrice") as string[];
  const unitCostPrices = formData.getAll("unitCostPrice") as string[];

  // Units removed client-side (the trash icon in ProductForm) simply aren't
  // present in the submission — delete anything not in the kept id set so
  // they don't survive as orphaned rows.
  const keptUnitIds = unitIds.filter(Boolean);
  if (keptUnitIds.length > 0) {
    await prisma.productUnit.deleteMany({ where: { productId, id: { notIn: keptUnitIds } } });
  } else {
    await prisma.productUnit.deleteMany({ where: { productId } });
  }

  for (let i = 0; i < unitLabels.length; i++) {
    const label = unitLabels[i]?.trim() || (priceByPhoto ? "Each" : "");
    if (!label) continue;
    const price = Number(unitPrices[i] ?? 0);
    const packSize = unitPackSizes[i]?.trim() ?? "";
    const costPrice = unitCostPrices[i]?.trim() ? Number(unitCostPrices[i]) : null;
    const gstApplicable = formData.get(`unitGstApplicable_${i}`) === "on";
    const priceExGstRaw = String(formData.get(`unitPriceExGst_${i}`) ?? "").trim();
    const priceExGst = gstApplicable && priceExGstRaw ? Number(priceExGstRaw) : null;
    // The rate always comes from the current shop-wide setting, never from
    // the client, so it can't drift from what Settings actually says.
    const gstRate = gstApplicable ? gstPercent : null;
    const costPriceIncGstRaw = String(formData.get(`unitCostPriceIncGst_${i}`) ?? "").trim();
    const costPriceIncGst = gstApplicable && costPriceIncGstRaw ? Number(costPriceIncGstRaw) : null;
    const id = unitIds[i];
    if (id) {
      await prisma.productUnit.update({
        where: { id },
        data: { label, packSize, price, costPrice, gstApplicable, priceExGst, gstRate, costPriceIncGst },
      });
    } else {
      await prisma.productUnit.create({
        data: { productId, label, packSize, price, costPrice, gstApplicable, priceExGst, gstRate, costPriceIncGst },
      });
    }
  }
  if (priceByPhoto) await syncUnitPriceFromPhotos(productId);

  revalidatePath("/admin/products");
  revalidatePath(`/admin/products/${productId}`);
  revalidatePath("/");
  updateTag("products");
  if (imageError) {
    redirect(`/admin/products/${productId}?imageError=${encodeURIComponent(imageError)}`);
  }
}

export async function deleteProduct(productId: string) {
  await requireCatalogManager();
  const deleted = await prisma.product.delete({ where: { id: productId } });
  if (deleted.videoUrl) await removeVideo(deleted.videoUrl).catch(() => {});
  revalidatePath("/admin/products");
  revalidatePath("/admin/inventory");
  revalidatePath("/");
  updateTag("products");
  redirect("/admin/products");
}

export async function removeProductImage(imageId: string) {
  await requireCatalogManager();
  const row = await prisma.productImage.findUnique({ where: { id: imageId } });
  if (!row) return;
  await removeUploadedImage(row.imageUrl);
  await prisma.productImage.delete({ where: { id: imageId } });
  const owner = await prisma.product.findUnique({ where: { id: row.productId }, select: { priceByPhoto: true } });
  if (owner?.priceByPhoto) await syncUnitPriceFromPhotos(row.productId);
  revalidatePath("/admin/products");
  revalidatePath(`/admin/products/${row.productId}`);
  revalidatePath("/");
  updateTag("products");
}

// Swaps the picture of an existing product photo, keeping its name, price,
// stock and position. The file gets a new name so browsers and the image
// optimiser can't keep showing the old picture from their caches. The old file
// is kept: past orders store its URL to show what the customer bought.
export async function replaceProductImage(
  imageId: string,
  formData: FormData
): Promise<{ id: string; imageUrl: string } | { error: string }> {
  await requireCatalogManager();
  const row = await prisma.productImage.findUnique({ where: { id: imageId } });
  if (!row) return { error: "That photo no longer exists. Please refresh the page." };

  const fileId = `${row.id}-${Date.now()}`;
  const file = formData.get("imageFile");
  const url = String(formData.get("imageUrl") ?? "").trim();
  let imageUrl: string;
  try {
    if (file instanceof File && file.size > 0) imageUrl = await saveImageFile("products", fileId, file);
    else if (url) imageUrl = await saveImageFromUrl("products", fileId, url);
    else return { error: "Choose a new photo first" };
  } catch (err) {
    return { error: err instanceof Error ? err.message : "Could not change that photo" };
  }

  await prisma.productImage.update({ where: { id: imageId }, data: { imageUrl } });
  revalidatePath("/admin/products");
  revalidatePath(`/admin/products/${row.productId}`);
  revalidatePath("/");
  updateTag("products");
  return { id: imageId, imageUrl };
}

// Moves a product photo one place left (-1) or right (+1). The first photo is
// the main one shown on the shop.
export async function moveProductImage(imageId: string, dir: -1 | 1) {
  await requireCatalogManager();
  const row = await prisma.productImage.findUnique({ where: { id: imageId }, select: { productId: true } });
  if (!row) throw new Error("That photo no longer exists. Please refresh the page.");
  const all = await prisma.productImage.findMany({
    where: { productId: row.productId },
    orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }],
    select: { id: true },
  });
  const i = all.findIndex((img) => img.id === imageId);
  const j = i + dir;
  if (i < 0 || j < 0 || j >= all.length) return;
  [all[i], all[j]] = [all[j], all[i]];
  // Renumber every photo so older products with equal sort numbers order cleanly too.
  await prisma.$transaction(all.map((img, idx) => prisma.productImage.update({ where: { id: img.id }, data: { sortOrder: idx } })));
  revalidatePath("/admin/products");
  revalidatePath(`/admin/products/${row.productId}`);
  revalidatePath("/");
  updateTag("products");
}

export async function adjustInventory(inventoryItemId: string, change: number, reason: string) {
  await requireCatalogManager();
  const item = await prisma.inventoryItem.findUnique({ where: { id: inventoryItemId } });
  if (!item) return;

  const newQty = Math.max(0, item.quantityOnHand + change);

  await prisma.inventoryItem.update({
    where: { id: inventoryItemId },
    data: {
      quantityOnHand: newQty,
      adjustments: { create: { change, reason: reason || "Manual adjustment" } },
    },
  });

  revalidatePath("/admin/inventory");
  revalidatePath("/");
}

export async function setInventoryThreshold(inventoryItemId: string, threshold: number) {
  await requireCatalogManager();
  await prisma.inventoryItem.update({
    where: { id: inventoryItemId },
    data: { lowStockThreshold: threshold },
  });
  revalidatePath("/admin/inventory");
}

export async function setUnitCostPrice(unitId: string, costPrice: number | null) {
  await requireCatalogManager();
  await prisma.productUnit.update({
    where: { id: unitId },
    data: { costPrice },
  });
  revalidatePath("/admin/inventory");
  revalidatePath("/admin/products");
}

export async function updateOrderStatus(orderId: string, status: OrderStatus) {
  const session = await requireStaff();
  if (!canSetOrderStatus(session.user.role, status)) {
    throw new Error("You do not have permission to set this order status");
  }

  const order = await prisma.order.findUnique({ where: { id: orderId }, select: { status: true } });
  if (!order) throw new Error("Order not found");
  if (order.status === "COMPLETE" || order.status === "CANCELLED") {
    throw new Error("This order is already finalized and its status can no longer be changed");
  }

  const role = session.user.role as StaffRole;
  const changedBy = `${session.user.name} (${ROLE_LABELS[role]})`;

  let paymentDeadline: Date | undefined;
  if (status === "PAYMENT_PROCESSING") {
    const days = await getPaymentDeadlineDays();
    paymentDeadline = new Date(Date.now() + days * 24 * 60 * 60 * 1000);
  }

  await prisma.$transaction(async (tx) => {
    // Guarded on the status we read, so a concurrent cancel can't return stock twice.
    const res = await tx.order.updateMany({
      where: { id: orderId, status: order.status },
      data: { status, ...(paymentDeadline ? { paymentDeadline } : {}) },
    });
    if (res.count === 0) throw new Error("This order was just updated by someone else. Please refresh and try again.");
    await tx.orderStatusHistory.create({ data: { orderId, status, changedBy } });
    if (status === "CANCELLED") await restoreVariantStock(tx, [orderId]);
  });
  if (status === "CANCELLED") updateTag("products");

  if (status === "COMPLETE") {
    await prisma.deliveryInfo.updateMany({
      where: { orderId },
      data: { deliveredAt: new Date() },
    });
  }
  const baseUrl = await siteUrl();
  after(() => sendOrderStatusEmail(orderId, baseUrl));
  revalidatePath("/admin/orders");
  revalidatePath(`/admin/orders/${orderId}`);
  revalidatePath("/account/orders");
}

export async function assignDelivery(orderId: string, staffId: string | null) {
  const session = await requireStaff();
  if (!canAssignDelivery(session.user.role)) {
    throw new Error("You do not have permission to assign deliveries");
  }
  if (staffId) {
    const staff = await prisma.user.findUnique({ where: { id: staffId } });
    if (!staff || staff.role !== "DELIVERY" || !staff.isActive) {
      throw new Error("Invalid delivery staff member");
    }
  }
  await prisma.order.update({
    where: { id: orderId },
    data: { assignedToId: staffId },
  });
  revalidatePath("/admin/orders");
  revalidatePath(`/admin/orders/${orderId}`);
}

export async function verifyPaymentSlip(orderId: string) {
  const session = await requirePaymentVerifier();
  const role = session.user.role as StaffRole;
  const verifiedBy = `${session.user.name} (${ROLE_LABELS[role]})`;

  const slip = await prisma.paymentSlip.findUnique({ where: { orderId } });
  if (!slip) throw new Error("No payment slip has been uploaded for this order");

  await prisma.paymentSlip.update({
    where: { orderId },
    data: { status: "VERIFIED", verifiedAt: new Date(), verifiedBy, rejectionReason: null },
  });

  revalidatePath(`/admin/orders/${orderId}`);
  revalidatePath("/admin/payments");
  revalidatePath("/account/orders");
}

export async function rejectPaymentSlip(orderId: string, reason: string) {
  await requirePaymentVerifier();
  if (!reason.trim()) throw new Error("A rejection reason is required");

  const slip = await prisma.paymentSlip.findUnique({ where: { orderId } });
  if (!slip) throw new Error("No payment slip has been uploaded for this order");

  await prisma.paymentSlip.update({
    where: { orderId },
    data: { status: "REJECTED", rejectionReason: reason.trim(), verifiedAt: null, verifiedBy: null },
  });

  revalidatePath(`/admin/orders/${orderId}`);
  revalidatePath("/admin/payments");
  revalidatePath("/account/orders");
}

// Gives a PayPal payment back to the customer. Returns errors instead of throwing
// (production hides thrown messages). The order itself is left for staff to cancel.
export async function refundPaypalPayment(orderId: string): Promise<{ error?: string; ok?: string }> {
  const session = await auth();
  if (!session?.user || session.user.role !== "ADMIN") return { error: "Only admins can refund payments." };

  const slip = await prisma.paymentSlip.findUnique({ where: { orderId } });
  if (!slip || slip.method !== "PAYPAL" || !slip.paypalCaptureId) return { error: "This order has no PayPal payment." };
  if (slip.refundedAt) return { ok: "Already refunded." };

  try {
    const refund = await refundPaypalCapture(slip.paypalCaptureId);
    if (refund.status !== "COMPLETED" && refund.status !== "PENDING") {
      return { error: `PayPal did not accept the refund (status ${refund.status}).` };
    }
  } catch (e) {
    console.error("PayPal refund failed", e);
    return { error: e instanceof PaypalError ? `PayPal: ${e.message}` : "Could not reach PayPal. Try again." };
  }

  const now = new Date();
  await prisma.paymentSlip.update({
    where: { orderId },
    data: {
      refundedAt: now,
      status: "REJECTED",
      rejectionReason: `Refunded via PayPal by ${session.user.name} on ${now.toISOString().slice(0, 10)}`,
    },
  });
  revalidatePath(`/admin/orders/${orderId}`);
  revalidatePath("/admin/payments");
  revalidatePath("/account/orders");
  return { ok: "Refunded. The money goes back to the customer's PayPal / card." };
}

export async function generateInvoice(orderId: string) {
  const session = await requireAdmin();
  const role = session.user.role as StaffRole;
  const changedBy = `${session.user.name} (${ROLE_LABELS[role]})`;

  const order = await prisma.order.findUnique({
    where: { id: orderId },
    include: { items: true, paymentSlip: true, invoice: true },
  });
  if (!order) throw new Error("Order not found");
  if (order.invoice) throw new Error("An invoice has already been generated for this order");
  if (order.paymentSlip?.status !== "VERIFIED") {
    throw new Error("Payment must be verified before an invoice can be generated");
  }

  const amount = orderTotal(order);
  const referenceNo = String(10000000 + Math.floor(Math.random() * 89999999));

  await prisma.order.update({
    where: { id: orderId },
    data: {
      status: "ORDER_INVOICED",
      invoice: { create: { referenceNo, amount } },
      history: { create: { status: "ORDER_INVOICED", changedBy } },
    },
  });
  const baseUrl = await siteUrl();
  after(() => sendOrderStatusEmail(orderId, baseUrl));

  revalidatePath(`/admin/orders/${orderId}`);
  revalidatePath("/admin/orders");
  revalidatePath("/admin/payments");
  revalidatePath("/account/orders");
}

export async function updateAppSettings(paymentDeadlineDays: number) {
  await requireAdmin();
  if (!Number.isInteger(paymentDeadlineDays) || paymentDeadlineDays < 1) {
    throw new Error("Deadline must be a whole number of days, at least 1");
  }
  await prisma.appSettings.upsert({
    where: { id: "singleton" },
    create: { id: "singleton", paymentDeadlineDays },
    update: { paymentDeadlineDays },
  });
  revalidatePath("/admin/settings");
}

// MVR per 1 USD used to charge PayPal payments. Returns errors (production hides thrown ones).
// Also saves the PayPal.me username (empty = turn the PayPal.me option off).
export async function updatePaypalRate(mvrPerUsd: number, meNameInput = "", emailInput = ""): Promise<{ error?: string }> {
  const session = await auth();
  if (!session?.user || session.user.role !== "ADMIN") return { error: "Only admins can change settings." };
  if (!Number.isFinite(mvrPerUsd) || mvrPerUsd < 1 || mvrPerUsd > 100) {
    return { error: "Enter how many MVR make 1 USD, e.g. 15.42." };
  }
  let paypalMeName: string | null = null;
  if (meNameInput.trim()) {
    paypalMeName = parsePaypalMeName(meNameInput);
    if (!paypalMeName) return { error: "Enter your PayPal.me name, e.g. bulksupply (letters and numbers only)." };
  }
  let paypalEmail: string | null = null;
  if (emailInput.trim()) {
    paypalEmail = parsePaypalEmail(emailInput);
    if (!paypalEmail) return { error: "Enter the email address of your PayPal account, e.g. you@example.com." };
  }
  const paypalMvrPerUsd = Math.round(mvrPerUsd * 10000) / 10000;
  await prisma.appSettings.upsert({
    where: { id: "singleton" },
    create: { id: "singleton", paypalMvrPerUsd, paypalMeName, paypalEmail },
    update: { paypalMvrPerUsd, paypalMeName, paypalEmail },
  });
  revalidatePath("/admin/settings");
  return {};
}

export async function updateGstPercent(gstPercent: number) {
  await updateTaxSettings((await getTaxSettings()).mode, gstPercent);
}

// Tax mode + GST rate. Existing orders keep the mode/rate they were placed
// with; this only affects prices shown and orders placed from now on.
export async function updateTaxSettings(taxMode: string, gstPercent: number) {
  await requireAdmin();
  if (!isTaxMode(taxMode)) throw new Error("Choose a tax mode");
  if (!Number.isFinite(gstPercent) || gstPercent < 0 || gstPercent > 100) {
    throw new Error("GST percentage must be a number between 0 and 100");
  }
  await prisma.appSettings.upsert({
    where: { id: "singleton" },
    create: { id: "singleton", gstPercent, taxMode },
    update: { gstPercent, taxMode },
  });
  updateTag("tax-settings");
  updateTag("products");
  revalidatePath("/", "layout");
}

export async function updateThemeColor(themeColor: string) {
  await requireAdmin();
  if (!isThemeColor(themeColor)) {
    throw new Error("Invalid theme color");
  }
  await prisma.appSettings.upsert({
    where: { id: "singleton" },
    create: { id: "singleton", themeColor },
    update: { themeColor },
  });
  revalidatePath("/", "layout");
}

export async function updateBusinessDetails(formData: FormData) {
  await requireAdmin();
  const businessName = String(formData.get("businessName") ?? "").trim();
  const businessAddress = String(formData.get("businessAddress") ?? "").trim() || null;
  const businessPhone = String(formData.get("businessPhone") ?? "").trim() || null;
  const businessEmail = String(formData.get("businessEmail") ?? "").trim() || null;
  const businessGstNo = String(formData.get("businessGstNo") ?? "").trim() || null;
  const bankName = String(formData.get("bankName") ?? "").trim() || null;
  const bankAccountName = String(formData.get("bankAccountName") ?? "").trim() || null;
  const bankAccountNumber = String(formData.get("bankAccountNumber") ?? "").trim() || null;

  if (!businessName) {
    throw new Error("Business name is required");
  }

  const data = {
    businessName,
    businessAddress,
    businessPhone,
    businessEmail,
    businessGstNo,
    bankName,
    bankAccountName,
    bankAccountNumber,
  };
  await prisma.appSettings.upsert({
    where: { id: "singleton" },
    create: { id: "singleton", ...data },
    update: data,
  });
  revalidatePath("/admin/settings");
  revalidatePath("/account/orders");
  revalidatePath("/cart");
}

export async function addBannerImage(slot: 1 | 2 | 3 | 4, formData: FormData) {
  await requireAdmin();
  if (slot < 1 || slot > 4) throw new Error("Invalid banner slot");

  const last = await prisma.bannerImage.findFirst({ where: { slot }, orderBy: { sortOrder: "desc" } });
  const row = await prisma.bannerImage.create({
    data: { slot, imageUrl: "", sortOrder: (last?.sortOrder ?? -1) + 1 },
  });

  try {
    const imageUrl = await saveUploadedImage("banners", row.id, formData);
    if (!imageUrl) throw new Error("Choose a file or paste an image URL");
    await prisma.bannerImage.update({ where: { id: row.id }, data: { imageUrl } });
    revalidatePath("/");
    revalidatePath("/admin/settings");
    updateTag("banners");
    return { id: row.id, imageUrl };
  } catch (err) {
    await prisma.bannerImage.delete({ where: { id: row.id } }).catch(() => {});
    throw err;
  }
}

export async function removeBannerImage(imageId: string) {
  await requireAdmin();
  const row = await prisma.bannerImage.findUnique({ where: { id: imageId } });
  if (!row) return;
  await removeUploadedImage(row.imageUrl);
  await prisma.bannerImage.delete({ where: { id: imageId } });
  revalidatePath("/");
  revalidatePath("/admin/settings");
  updateTag("banners");
}

export async function upsertDelivery(orderId: string, formData: FormData) {
  await requireStaff();
  const location = String(formData.get("location") ?? "").trim();
  const addressDetails = String(formData.get("addressDetails") ?? "").trim() || null;
  const addressLocation = String(formData.get("addressLocation") ?? "").trim() || null;
  const deliveryMethod = String(formData.get("deliveryMethod") ?? "delivery");
  const customerReference = String(formData.get("customerReference") ?? "").trim() || null;

  await prisma.order.update({
    where: { id: orderId },
    data: {
      deliveryMethod,
      customerReference,
      delivery: {
        upsert: {
          create: { location, addressDetails, addressLocation },
          update: { location, addressDetails, addressLocation },
        },
      },
    },
  });

  revalidatePath(`/admin/orders/${orderId}`);
  revalidatePath("/account/orders");
}

export async function createCategory(formData: FormData) {
  await requireCatalogManager();
  const name = String(formData.get("name") ?? "").trim();
  const parentId = String(formData.get("parentId") ?? "").trim() || null;
  if (!name) throw new Error("Category name is required");

  if (parentId) {
    const parent = await prisma.category.findUnique({ where: { id: parentId } });
    if (!parent) throw new Error("Parent category not found");
    if (parent.parentId) throw new Error("Subcategories can only be one level deep");
  }

  try {
    const category = await prisma.category.create({ data: { name, slug: slugify(name), parentId } });
    revalidatePath("/admin/products");
    revalidatePath("/");
    updateTag("categories");
    return category;
  } catch (err) {
    if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002") {
      throw new Error("A category with this name already exists");
    }
    throw err;
  }
}

export async function updateCategory(categoryId: string, formData: FormData) {
  await requireCatalogManager();
  const name = String(formData.get("name") ?? "").trim();
  if (!name) throw new Error("Category name is required");

  try {
    const category = await prisma.category.update({
      where: { id: categoryId },
      data: { name, slug: slugify(name) },
    });
    revalidatePath("/admin/products");
    revalidatePath("/");
    updateTag("categories");
    return category;
  } catch (err) {
    if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002") {
      throw new Error("A category with this name already exists");
    }
    throw err;
  }
}

export async function deleteCategory(categoryId: string) {
  await requireCatalogManager();
  const [productCount, childCount] = await Promise.all([
    prisma.product.count({ where: { categoryId } }),
    prisma.category.count({ where: { parentId: categoryId } }),
  ]);
  if (productCount > 0) {
    throw new Error(`Cannot delete — ${productCount} product${productCount === 1 ? "" : "s"} still use this category`);
  }
  if (childCount > 0) {
    throw new Error(`Cannot delete — ${childCount} subcategor${childCount === 1 ? "y" : "ies"} still exist under this category`);
  }
  await prisma.category.delete({ where: { id: categoryId } });
  revalidatePath("/admin/products");
  revalidatePath("/");
  updateTag("categories");
}

// Returns { error } rather than throwing: production builds hide thrown
// Server Action messages, so the admin would only see a generic error.
export async function createStaffUser(formData: FormData) {
  const session = await requireAdmin();

  const firstName = String(formData.get("firstName") ?? "").trim();
  const lastName = String(formData.get("lastName") ?? "").trim();
  const email = String(formData.get("email") ?? "").trim().toLowerCase();
  // Same format checkout saves phones in, so the duplicate check below matches.
  const phone = normalizePhone(String(formData.get("phone") ?? ""));
  const password = String(formData.get("password") ?? "");
  const role = String(formData.get("role") ?? "CASHIER") as Role;

  if (!firstName || !lastName || !email || !phone) return { error: "Please fill in every field" };
  if (password.length < 6) return { error: "Password must be at least 6 characters" };
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return { error: "Please enter a valid email address" };
  if (role !== "CASHIER" && role !== "DELIVERY" && role !== "ADMIN") return { error: "Invalid role" };
  if (role === "ADMIN" && !isSuperAdmin(session.user as { email: string; role: string })) {
    return { error: "Only the super admin can add Admin accounts" };
  }

  const matches = await prisma.user.findMany({
    where: { OR: [{ email: { equals: email, mode: "insensitive" } }, { phone }] },
  });
  // Someone who only ever checked out as a guest has no usable login, so their
  // guest account becomes the staff account (past orders stay linked to it).
  const guest = matches.length === 1 && matches[0].isGuest ? matches[0] : null;
  if (matches.length > 0 && !guest) {
    const who = matches.find((u) => u.email.toLowerCase() === email) ? "email" : "phone number";
    const kind = matches.some((u) => u.role === "CUSTOMER") ? "a customer account" : "another staff account";
    return { error: `This ${who} is already used by ${kind}. Please use a different one.` };
  }

  const passwordHash = await bcrypt.hash(password, 10);
  const data = { firstName, lastName, email, phone, passwordHash, role, isGuest: false, isActive: true };
  let user;
  try {
    user = guest
      ? await prisma.user.update({ where: { id: guest.id }, data })
      : await prisma.user.create({ data });
  } catch (err) {
    if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002") {
      return { error: "This email or phone number is already in use. Please use a different one." };
    }
    throw err;
  }

  revalidatePath("/admin/staff");
  return {
    id: user.id,
    name: `${user.firstName} ${user.lastName}`,
    email: user.email,
    phone: user.phone,
    role: user.role as StaffRole,
    roleLabel: ROLE_LABELS[user.role as StaffRole],
    isActive: user.isActive,
  };
}

// Who may take away a staff member's access:
//   - nobody can remove themselves or a super admin;
//   - Cashier / Delivery accounts: any Admin can deactivate, only the super admin can delete;
//   - other Admin accounts: only the super admin can deactivate or delete;
//   - there must always be at least one active Admin left.
async function assertCanManageStaff(
  actor: { id: string; email?: string | null; role: string },
  userId: string,
  action: "deactivate" | "reactivate" | "delete",
) {
  if (userId === actor.id) throw new Error("You can't change your own account here");
  const actorIsSuper = isSuperAdmin({ email: actor.email ?? "", role: actor.role });
  const target = await prisma.user.findUnique({
    where: { id: userId },
    select: { role: true, isActive: true, email: true },
  });
  if (!target || !isStaffRole(target.role)) throw new Error("Staff member not found");
  if (isSuperAdmin(target)) throw new Error("The super admin account can't be changed from here");
  if (action === "delete" && !actorIsSuper) throw new Error("Only the super admin can delete staff accounts");
  if (target.role === "ADMIN" && !actorIsSuper) throw new Error("Only the super admin can manage other Admin accounts");
  if (action !== "reactivate" && target.role === "ADMIN" && target.isActive) {
    const otherAdmins = await prisma.user.count({ where: { role: "ADMIN", isActive: true, id: { not: userId } } });
    if (otherAdmins === 0) throw new Error("This is the last active Admin — add another Admin first");
  }
  return target;
}

export async function deactivateStaffUser(userId: string) {
  const session = await requireAdmin();
  await assertCanManageStaff(session.user, userId, "deactivate");
  await prisma.user.update({ where: { id: userId }, data: { isActive: false } });
  revalidatePath("/admin/staff");
}

// Permanently deletes a staff login (super admin only). Deliveries assigned
// to them become unassigned (FK is SetNull); names already written into order
// history, slip verifications and purchase invoices are plain text and stay.
export async function deleteStaffUser(userId: string) {
  const session = await requireAdmin();
  await assertCanManageStaff(session.user, userId, "delete");

  const ownOrders = await prisma.order.count({ where: { userId } });
  if (ownOrders > 0) {
    throw new Error(
      `This person has ${ownOrders} order${ownOrders === 1 ? "" : "s"} as a customer, so the account can't be deleted. Deactivate it instead.`,
    );
  }

  await prisma.user.delete({ where: { id: userId } });
  revalidatePath("/admin/staff");
  revalidatePath("/admin/orders");
}

export async function reactivateStaffUser(userId: string) {
  const session = await requireAdmin();
  await assertCanManageStaff(session.user, userId, "reactivate");
  await prisma.user.update({ where: { id: userId }, data: { isActive: true } });
  revalidatePath("/admin/staff");
}

export async function changeOwnPassword(currentPassword: string, newPassword: string) {
  const session = await requireStaff();
  if (newPassword.length < 6) {
    throw new Error("New password must be at least 6 characters");
  }
  const user = await prisma.user.findUnique({ where: { id: session.user.id } });
  if (!user) throw new Error("Account not found");

  const valid = await bcrypt.compare(currentPassword, user.passwordHash);
  if (!valid) throw new Error("Current password is incorrect");

  const passwordHash = await bcrypt.hash(newPassword, 10);
  await prisma.user.update({ where: { id: user.id }, data: { passwordHash } });
}

export async function updateBusinessAccountStatus(accountId: string, status: AccountStatus) {
  await requireAdmin();
  await prisma.businessAccount.update({
    where: { id: accountId },
    data: { status },
  });
  revalidatePath("/admin/accounts");
}

export async function createPurchaseInvoice(formData: FormData) {
  const session = await requireCatalogManager();

  const shopName = String(formData.get("shopName") ?? "").trim();
  const gstNumber = String(formData.get("gstNumber") ?? "").trim() || null;
  const invoiceNumber = String(formData.get("invoiceNumber") ?? "").trim();
  const invoiceDateStr = String(formData.get("invoiceDate") ?? "");

  if (!shopName || !invoiceNumber || !invoiceDateStr) {
    throw new Error("Shop name, invoice number, and date are required");
  }
  const invoiceDate = new Date(invoiceDateStr);
  if (Number.isNaN(invoiceDate.getTime())) {
    throw new Error("Invalid invoice date");
  }

  const productIds = formData.getAll("itemProductId") as string[];
  const quantities = formData.getAll("itemQuantity") as string[];
  const costsExGst = formData.getAll("itemCostExGst") as string[];

  const items = productIds
    .map((productId, i) => {
      const quantity = Math.trunc(Number(quantities[i] ?? 0));
      const costPriceExGst = Number(costsExGst[i] ?? 0);
      const costIncGstRaw = String(formData.get(`itemCostIncGst_${i}`) ?? "").trim();
      const costPriceIncGst = costIncGstRaw ? Number(costIncGstRaw) : costPriceExGst;
      return { productId, quantity, costPriceExGst, costPriceIncGst, lineTotal: quantity * costPriceIncGst };
    })
    .filter((it) => it.productId && it.quantity > 0 && it.costPriceExGst >= 0 && it.costPriceIncGst >= 0);

  if (items.length === 0) {
    throw new Error("Add at least one line item with a product, quantity, and cost price");
  }

  const subtotal = items.reduce((sum, it) => sum + it.quantity * it.costPriceExGst, 0);
  const totalAmount = items.reduce((sum, it) => sum + it.lineTotal, 0);
  const gstTotal = totalAmount - subtotal;

  const role = session.user.role as StaffRole;
  const createdBy = `${session.user.name} (${ROLE_LABELS[role]})`;

  const invoice = await prisma.purchaseInvoice.create({
    data: {
      shopName,
      gstNumber,
      invoiceNumber,
      invoiceDate,
      subtotal,
      gstTotal,
      totalAmount,
      createdBy,
      items: { create: items },
    },
  });

  revalidatePath("/admin/purchases");
  redirect(`/admin/purchases/${invoice.id}`);
}

export async function approvePurchaseInvoice(invoiceId: string) {
  const session = await requireAdmin();
  if (!canApprovePurchaseInvoice(session.user.role)) {
    throw new Error("Only an admin can approve a purchase invoice");
  }

  const invoice = await prisma.purchaseInvoice.findUnique({
    where: { id: invoiceId },
    include: { items: true },
  });
  if (!invoice) throw new Error("Purchase invoice not found");
  if (invoice.status !== "PENDING") {
    throw new Error("This invoice has already been processed");
  }

  const role = session.user.role as StaffRole;
  const approvedBy = `${session.user.name} (${ROLE_LABELS[role]})`;

  await prisma.$transaction(async (tx) => {
    for (const item of invoice.items) {
      const inventoryItem = await tx.inventoryItem.upsert({
        where: { productId: item.productId },
        create: { productId: item.productId, quantityOnHand: item.quantity },
        update: { quantityOnHand: { increment: item.quantity } },
      });
      await tx.inventoryAdjustment.create({
        data: {
          inventoryItemId: inventoryItem.id,
          change: item.quantity,
          reason: `Purchase invoice #${invoice.invoiceNumber} (${invoice.shopName}) approved`,
        },
      });

      // Roll the latest purchase cost into the product's default unit so
      // margins/inventory reports reflect the newest cost price.
      const defaultUnit = await tx.productUnit.findFirst({
        where: { productId: item.productId, isDefault: true },
      });
      if (defaultUnit) {
        const hasGst = item.costPriceIncGst > item.costPriceExGst;
        await tx.productUnit.update({
          where: { id: defaultUnit.id },
          data: {
            costPrice: item.costPriceExGst,
            costPriceIncGst: hasGst ? item.costPriceIncGst : null,
            gstApplicable: hasGst || defaultUnit.gstApplicable,
            gstRate: hasGst
              ? Math.round(((item.costPriceIncGst - item.costPriceExGst) / item.costPriceExGst) * 10000) / 100
              : defaultUnit.gstRate,
          },
        });
      }
    }

    await tx.purchaseInvoice.update({
      where: { id: invoiceId },
      data: { status: "APPROVED", approvedBy, approvedAt: new Date() },
    });
  });

  revalidatePath("/admin/purchases");
  revalidatePath(`/admin/purchases/${invoiceId}`);
  revalidatePath("/admin/inventory");
  revalidatePath("/admin/products");
}

export async function rejectPurchaseInvoice(invoiceId: string, reason: string) {
  const session = await requireAdmin();
  if (!canApprovePurchaseInvoice(session.user.role)) {
    throw new Error("Only an admin can reject a purchase invoice");
  }
  if (!reason.trim()) throw new Error("A rejection reason is required");

  const invoice = await prisma.purchaseInvoice.findUnique({ where: { id: invoiceId } });
  if (!invoice) throw new Error("Purchase invoice not found");
  if (invoice.status !== "PENDING") {
    throw new Error("This invoice has already been processed");
  }

  const role = session.user.role as StaffRole;
  await prisma.purchaseInvoice.update({
    where: { id: invoiceId },
    data: {
      status: "REJECTED",
      rejectionReason: reason.trim(),
      approvedBy: `${session.user.name} (${ROLE_LABELS[role]})`,
      approvedAt: new Date(),
    },
  });

  revalidatePath("/admin/purchases");
  revalidatePath(`/admin/purchases/${invoiceId}`);
}

export async function deletePurchaseInvoice(invoiceId: string) {
  await requireCatalogManager();
  const invoice = await prisma.purchaseInvoice.findUnique({ where: { id: invoiceId } });
  if (!invoice) return;
  if (invoice.status !== "PENDING") {
    throw new Error("Only a pending invoice can be deleted");
  }
  await prisma.purchaseInvoice.delete({ where: { id: invoiceId } });
  revalidatePath("/admin/purchases");
  redirect("/admin/purchases");
}

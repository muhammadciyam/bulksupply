"use server";

import { revalidatePath, updateTag } from "next/cache";
import { auth } from "@/auth";
import { prisma } from "@/lib/prisma";
import { canManageCatalog } from "@/lib/roles";

export type DealFormState = { error?: string; ok?: string } | null;

async function canEdit() {
  const session = await auth();
  return !!session?.user && canManageCatalog(session.user.role);
}

function refresh() {
  updateTag("deals");
  revalidatePath("/admin/deals");
}

const MAX_DAYS = 60;

type DealTimes = { percent: number; startsAt: Date; endsAt: Date; maxQty: number | null };

// Shared checks for creating and editing. The browser sends exact ISO times,
// so the shop's time zone is respected.
function readTimes(formData: FormData): DealTimes | { error: string } {
  const percent = Math.round(Number(formData.get("percent")));
  const startsAt = new Date(String(formData.get("startsAt") ?? ""));
  const endsAt = new Date(String(formData.get("endsAt") ?? ""));
  const maxRaw = String(formData.get("maxQty") ?? "").trim();
  const maxQty = maxRaw === "" ? null : Math.floor(Number(maxRaw));

  if (!(percent >= 1 && percent <= 90)) return { error: "Discount must be between 1% and 90%." };
  if (isNaN(startsAt.getTime()) || isNaN(endsAt.getTime())) return { error: "Please set when the deal starts and ends." };
  if (endsAt <= startsAt) return { error: "The deal must end after it starts." };
  if (endsAt.getTime() <= Date.now()) return { error: "That end time has already passed." };
  if (endsAt.getTime() - startsAt.getTime() > MAX_DAYS * 24 * 3600 * 1000) return { error: `A deal can run for at most ${MAX_DAYS} days.` };
  if (maxQty != null && !(maxQty >= 1)) return { error: "Quantity limit must be at least 1, or left empty." };
  return { percent, startsAt, endsAt, maxQty };
}

// Errors are returned, not thrown: production hides thrown Server Action messages.
// One form can put the same deal on many products (picked one by one or a whole category).
export async function createDeal(_prev: DealFormState, formData: FormData): Promise<DealFormState> {
  if (!(await canEdit())) return { error: "You don't have permission to manage deals." };

  const productIds = [...new Set(formData.getAll("productId").map(String).filter(Boolean))];
  const kind = formData.get("kind") === "LIMITED" ? "LIMITED" : "FLASH";
  if (productIds.length === 0) return { error: "Please choose at least one product." };
  if (productIds.length > 500) return { error: "Choose at most 500 products at once." };

  const t = readTimes(formData);
  if ("error" in t) return t;

  const products = await prisma.product.findMany({ where: { id: { in: productIds } }, select: { id: true, name: true } });
  if (products.length === 0) return { error: "Those products no longer exist." };

  // Products that already have a deal during this time are skipped, not doubled up.
  const busy = await prisma.deal.findMany({
    where: { productId: { in: products.map((p) => p.id) }, startsAt: { lt: t.endsAt }, endsAt: { gt: t.startsAt } },
    select: { productId: true },
  });
  const busyIds = new Set(busy.map((b) => b.productId));
  const free = products.filter((p) => !busyIds.has(p.id));
  const skipped = products.filter((p) => busyIds.has(p.id));

  if (free.length === 0) {
    return {
      error:
        products.length === 1
          ? `${products[0].name} already has a deal during that time. End or edit it first.`
          : "All of these products already have a deal during that time.",
    };
  }

  await prisma.deal.createMany({
    data: free.map((p) => ({ productId: p.id, kind, percent: t.percent, startsAt: t.startsAt, endsAt: t.endsAt, maxQty: t.maxQty })),
  });
  refresh();

  const what = free.length === 1 ? free[0].name : `${free.length} products`;
  const note =
    skipped.length > 0
      ? ` Skipped ${skipped.length} that already had a deal: ${skipped.slice(0, 3).map((p) => p.name).join(", ")}${skipped.length > 3 ? "…" : ""}.`
      : "";
  return { ok: `Deal created: ${t.percent}% off ${what}.${note}` };
}

// Change the discount, times or quantity limit of a live or scheduled deal.
export async function updateDeal(id: string, formData: FormData): Promise<DealFormState> {
  if (!(await canEdit())) return { error: "You don't have permission to manage deals." };

  const deal = await prisma.deal.findUnique({ where: { id }, select: { productId: true, startsAt: true, endsAt: true, soldQty: true } });
  if (!deal) return { error: "That deal no longer exists." };
  if (deal.endsAt.getTime() <= Date.now()) return { error: "This deal has ended. Create a new one instead." };

  // A deal that has already started keeps its start time.
  if (deal.startsAt.getTime() <= Date.now()) formData.set("startsAt", deal.startsAt.toISOString());
  const t = readTimes(formData);
  if ("error" in t) return t;
  if (t.maxQty != null && t.maxQty < deal.soldQty) {
    return { error: `${deal.soldQty} are already sold at this price, so the limit can't be lower than that.` };
  }

  const overlapping = await prisma.deal.count({
    where: { id: { not: id }, productId: deal.productId, startsAt: { lt: t.endsAt }, endsAt: { gt: t.startsAt } },
  });
  if (overlapping > 0) return { error: "Another deal on this product runs during that time." };

  await prisma.deal.update({ where: { id }, data: t });
  refresh();
  return { ok: "Deal updated." };
}

export async function endDealNow(id: string): Promise<DealFormState> {
  if (!(await canEdit())) return { error: "You don't have permission to manage deals." };
  const now = new Date();
  const deal = await prisma.deal.findUnique({ where: { id }, select: { startsAt: true, endsAt: true } });
  if (!deal) return { error: "That deal no longer exists." };
  if (deal.endsAt <= now) return { ok: "Already ended." };
  // A scheduled deal that never started is simply moved to "ended" at its start time.
  await prisma.deal.update({
    where: { id },
    data: deal.startsAt > now ? { startsAt: now, endsAt: now } : { endsAt: now },
  });
  refresh();
  return { ok: "Deal ended." };
}

export async function deleteDeal(id: string): Promise<DealFormState> {
  if (!(await canEdit())) return { error: "You don't have permission to manage deals." };
  await prisma.deal.deleteMany({ where: { id } });
  refresh();
  return { ok: "Deal deleted." };
}

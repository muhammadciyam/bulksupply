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

// Errors are returned, not thrown: production hides thrown Server Action messages.
export async function createDeal(_prev: DealFormState, formData: FormData): Promise<DealFormState> {
  if (!(await canEdit())) return { error: "You don't have permission to manage deals." };

  const productId = String(formData.get("productId") ?? "");
  const kind = formData.get("kind") === "LIMITED" ? "LIMITED" : "FLASH";
  const percent = Math.round(Number(formData.get("percent")));
  // The browser sends exact ISO times, so the shop's time zone is respected.
  const startsAt = new Date(String(formData.get("startsAt") ?? ""));
  const endsAt = new Date(String(formData.get("endsAt") ?? ""));
  const maxRaw = String(formData.get("maxQty") ?? "").trim();
  const maxQty = maxRaw === "" ? null : Math.floor(Number(maxRaw));

  if (!productId) return { error: "Please choose a product." };
  if (!(percent >= 1 && percent <= 90)) return { error: "Discount must be between 1% and 90%." };
  if (isNaN(startsAt.getTime()) || isNaN(endsAt.getTime())) return { error: "Please set when the deal starts and ends." };
  if (endsAt <= startsAt) return { error: "The deal must end after it starts." };
  if (endsAt.getTime() <= Date.now()) return { error: "That end time has already passed." };
  if (endsAt.getTime() - startsAt.getTime() > 60 * 24 * 3600 * 1000) return { error: "A deal can run for at most 60 days." };
  if (maxQty != null && !(maxQty >= 1)) return { error: "Quantity limit must be at least 1, or left empty." };

  const product = await prisma.product.findUnique({ where: { id: productId }, select: { name: true } });
  if (!product) return { error: "That product no longer exists." };

  const overlapping = await prisma.deal.count({
    where: { productId, startsAt: { lt: endsAt }, endsAt: { gt: startsAt } },
  });
  if (overlapping > 0) {
    return { error: `${product.name} already has a deal during that time. End or delete it first.` };
  }

  await prisma.deal.create({ data: { productId, kind, percent, startsAt, endsAt, maxQty } });
  refresh();
  return { ok: `Deal created: ${percent}% off ${product.name}.` };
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

"use server";

import { revalidatePath, updateTag } from "next/cache";
import { auth } from "@/auth";
import { prisma } from "@/lib/prisma";

export type ReviewState = { error?: string; ok?: string } | null;

// Writes (or updates) the logged-in customer's review of a product.
// Returns messages instead of throwing: production hides thrown messages.
export async function submitReview(_prev: ReviewState, formData: FormData): Promise<ReviewState> {
  const session = await auth();
  if (!session?.user) return { error: "Please log in to write a review." };
  if (session.user.role !== "CUSTOMER") return { error: "Only customer accounts can write reviews." };

  const productId = String(formData.get("productId") ?? "");
  const rating = Math.round(Number(formData.get("rating")));
  const comment = String(formData.get("comment") ?? "").trim().slice(0, 1000);
  if (!(rating >= 1 && rating <= 5)) return { error: "Please choose 1 to 5 stars." };

  const product = await prisma.product.findUnique({ where: { id: productId }, select: { id: true, slug: true } });
  if (!product) return { error: "That product no longer exists." };

  // Verified when the customer has an order with this product that wasn't cancelled.
  const bought = await prisma.orderItem.count({
    where: { productId, order: { userId: session.user.id, status: { not: "CANCELLED" } } },
  });

  await prisma.productReview.upsert({
    where: { productId_userId: { productId, userId: session.user.id } },
    create: { productId, userId: session.user.id, rating, comment: comment || null, isVerified: bought > 0 },
    update: { rating, comment: comment || null, isVerified: bought > 0 },
  });

  updateTag("reviews");
  revalidatePath(`/product/${product.slug}`);
  return { ok: "Thanks! Your review is posted." };
}

// Admins can remove a review (e.g. spam or abuse).
export async function deleteReview(reviewId: string): Promise<{ error?: string }> {
  const session = await auth();
  if (session?.user?.role !== "ADMIN") return { error: "Only admins can delete reviews." };
  const review = await prisma.productReview.findUnique({
    where: { id: reviewId },
    select: { product: { select: { slug: true } } },
  });
  if (!review) return {};
  await prisma.productReview.delete({ where: { id: reviewId } });
  updateTag("reviews");
  revalidatePath(`/product/${review.product.slug}`);
  return {};
}

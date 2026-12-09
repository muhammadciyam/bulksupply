import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";

// First photo of each product, for cart lines saved before carts kept photos.
// GET /api/cart-images?ids=a,b,c  ->  { [productId]: imageUrl }
export async function GET(req: Request) {
  const ids = (new URL(req.url).searchParams.get("ids") ?? "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean)
    .slice(0, 100);
  if (ids.length === 0) return NextResponse.json({});

  const images = await prisma.productImage.findMany({
    where: { productId: { in: ids } },
    orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }],
    select: { productId: true, imageUrl: true },
  });
  const map: Record<string, string> = {};
  for (const img of images) map[img.productId] ??= img.imageUrl;
  return NextResponse.json(map);
}

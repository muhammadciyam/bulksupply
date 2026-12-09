import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";

// Details that cart lines saved in older versions of the cart lack:
// each product's first photo and the GST rate of each of its units.
// GET /api/cart-images?ids=a,b,c
//   -> { images: { [productId]: url }, gst: { ["productId|unitLabel"]: rate } }
export async function GET(req: Request) {
  const ids = (new URL(req.url).searchParams.get("ids") ?? "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean)
    .slice(0, 100);
  if (ids.length === 0) return NextResponse.json({ images: {}, gst: {} });

  const [images, units, settings] = await Promise.all([
    prisma.productImage.findMany({
      where: { productId: { in: ids } },
      orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }],
      select: { productId: true, imageUrl: true },
    }),
    prisma.productUnit.findMany({
      where: { productId: { in: ids } },
      select: { productId: true, label: true, gstApplicable: true, gstRate: true },
    }),
    prisma.appSettings.findUnique({ where: { id: "singleton" }, select: { gstPercent: true } }),
  ]);

  const imageMap: Record<string, string> = {};
  for (const img of images) imageMap[img.productId] ??= img.imageUrl;
  const gstMap: Record<string, number> = {};
  for (const u of units) {
    gstMap[`${u.productId}|${u.label}`] = u.gstApplicable ? (u.gstRate ?? settings?.gstPercent ?? 0) : 0;
  }
  return NextResponse.json({ images: imageMap, gst: gstMap });
}

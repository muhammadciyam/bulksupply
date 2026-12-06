-- AlterTable
ALTER TABLE "Product" ADD COLUMN "videoUrl" TEXT;

-- AlterTable
ALTER TABLE "ProductImage" ADD COLUMN "label" TEXT,
ADD COLUMN "outOfStock" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN "price" DOUBLE PRECISION;

-- AlterTable
ALTER TABLE "OrderItem" ADD COLUMN "variantImageUrl" TEXT,
ADD COLUMN "variantLabel" TEXT;

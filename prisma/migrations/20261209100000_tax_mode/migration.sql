-- Tax mode: shop-wide setting, plus a snapshot on each order and line.
ALTER TABLE "AppSettings" ADD COLUMN "taxMode" TEXT NOT NULL DEFAULT 'INCLUSIVE';

ALTER TABLE "Order" ADD COLUMN "taxMode" TEXT,
ADD COLUMN "taxRate" DOUBLE PRECISION,
ADD COLUMN "taxAmount" DOUBLE PRECISION NOT NULL DEFAULT 0;

ALTER TABLE "OrderItem" ADD COLUMN "taxable" BOOLEAN NOT NULL DEFAULT false;

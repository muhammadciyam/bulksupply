-- Products can be priced per photo instead of per unit.
ALTER TABLE "Product" ADD COLUMN "priceByPhoto" BOOLEAN NOT NULL DEFAULT false;

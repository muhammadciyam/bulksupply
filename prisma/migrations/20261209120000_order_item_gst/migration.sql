-- GST % included in each order line price (0 = no GST, NULL = recorded before this change).
ALTER TABLE "OrderItem" ADD COLUMN "gstRate" DOUBLE PRECISION;

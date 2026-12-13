-- AlterTable
ALTER TABLE "PaymentSlip" ADD COLUMN "method" TEXT NOT NULL DEFAULT 'BANK_SLIP',
ADD COLUMN "paypalOrderId" TEXT,
ADD COLUMN "paypalCaptureId" TEXT,
ADD COLUMN "paidAmount" DOUBLE PRECISION,
ADD COLUMN "paidCurrency" TEXT,
ADD COLUMN "refundedAt" TIMESTAMP(3);

-- CreateIndex
CREATE UNIQUE INDEX "PaymentSlip_paypalCaptureId_key" ON "PaymentSlip"("paypalCaptureId");

-- AlterTable
ALTER TABLE "AppSettings" ADD COLUMN "paypalMvrPerUsd" DOUBLE PRECISION NOT NULL DEFAULT 15.42;

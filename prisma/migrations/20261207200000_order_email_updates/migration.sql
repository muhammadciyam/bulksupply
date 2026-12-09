-- Customers can opt in at checkout to receive order status emails.
ALTER TABLE "Order" ADD COLUMN "emailUpdates" BOOLEAN NOT NULL DEFAULT false;

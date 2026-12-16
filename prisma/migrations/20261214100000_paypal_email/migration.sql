-- PayPal account email for payments without API keys.
ALTER TABLE "AppSettings" ADD COLUMN IF NOT EXISTS "paypalEmail" TEXT;

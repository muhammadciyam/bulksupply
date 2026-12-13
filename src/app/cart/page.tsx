import { connection } from "next/server";
import { getBankDetails } from "@/lib/payment-info";
import { getPaypalPublicConfig } from "@/lib/paypal";
import { CartCheckout } from "./CartCheckout";

// Open to everyone: guests check out with their contact details, no account needed.
export default async function CartPage() {
  // Read bank details, PayPal keys and the exchange rate per visit, not once at build time.
  await connection();
  const [bank, paypal] = await Promise.all([getBankDetails(), getPaypalPublicConfig()]);
  return <CartCheckout bank={bank} paypal={paypal} />;
}

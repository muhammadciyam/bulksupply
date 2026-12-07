import { getBankDetails } from "@/lib/payment-info";
import { CartCheckout } from "./CartCheckout";

// Open to everyone: guests check out with their contact details, no account needed.
export default async function CartPage() {
  const bank = await getBankDetails();
  return <CartCheckout bank={bank} />;
}

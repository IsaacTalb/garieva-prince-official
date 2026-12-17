import { CheckoutFlow } from "@/components/checkout/checkout-flow";
import styles from "@/components/checkout/checkout-flow.module.css";
import { getCurrentUser } from "@/lib/auth/session";
import { checkoutSetup } from "@/lib/checkout/config";

export const dynamic = "force-dynamic";
export const metadata = { title: "Checkout" };
export default async function CheckoutPage() {
  const user = await getCurrentUser();
  const { qr, proofs } = checkoutSetup();
  return (
    <section className={styles.checkoutPage}>
      <h1>Checkout</h1>
      <CheckoutFlow checkout key={user?.id} customerId={user?.id} configured={qr === "configured" && proofs} />
    </section>
  );
}

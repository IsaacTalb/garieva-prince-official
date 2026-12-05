import { CheckoutFlow } from "@/components/checkout/checkout-flow";
import { PageIntro } from "@/components/shared/page-intro";

export const metadata = { title: "Shopping cart" };
export default function CartPage() {
  return <><PageIntro eyebrow="Garieva Prince" title="Shopping cart"><p>Review your selected pieces.</p></PageIntro>
    <section className="page-content"><CheckoutFlow checkout={false} /></section></>;
}

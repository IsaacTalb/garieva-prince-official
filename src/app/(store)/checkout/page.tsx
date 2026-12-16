import { CheckoutFlow } from "@/components/checkout/checkout-flow";
import { PageIntro } from "@/components/shared/page-intro";
import { getCurrentUser } from "@/lib/auth/session";
import { checkoutConfiguration, isCheckoutProofStorageConfigured } from "@/lib/checkout/config";

export const dynamic = "force-dynamic";
export const metadata = { title: "Checkout" };
export default async function CheckoutPage() {
  const user = await getCurrentUser();
  return <><PageIntro eyebrow="Garieva Prince" title="Checkout"><p>Choose how you pay and provide your delivery address.</p></PageIntro>
    <section className="page-content"><CheckoutFlow checkout signedIn={Boolean(user)} configured={Boolean(checkoutConfiguration()) && isCheckoutProofStorageConfigured()} /></section></>;
}

import "server-only";
import { getDatabase } from "@/lib/db/d1/client";
import { checkoutConfiguration, isCheckoutProofStorageConfigured } from "./config";
import { fetchMerchantQr } from "./qr-image";
import {
  CheckoutUnavailable,
  getCheckoutPaymentUsingDatabase,
  placeCheckoutUsingDatabase,
} from "./placement";
export { CheckoutError, CheckoutUnavailable, checkoutInput } from "./placement";

export async function getCheckoutPayment(orderId: string, userId: string) {
  return getCheckoutPaymentUsingDatabase(orderId, userId, getDatabase());
}

export async function placeCheckout(
  input: Parameters<typeof placeCheckoutUsingDatabase>[0],
  user: { id: string; email: string },
) {
  const config = checkoutConfiguration();
  return placeCheckoutUsingDatabase(input, user, getDatabase(), config && {
    ...config,
    async beforeReservation() {
      if (!isCheckoutProofStorageConfigured() || !(await fetchMerchantQr(config.qrUrl)).ok) {
        throw new CheckoutUnavailable("Payment is temporarily unavailable. Please try again later.");
      }
    },
  });
}

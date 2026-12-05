import "server-only";
import { getDatabase } from "@/lib/db/d1/client";
import { checkoutConfiguration } from "./config";
import {
  getCheckoutPaymentUsingDatabase,
  placeCheckoutUsingDatabase,
} from "./placement";
export { CheckoutError, checkoutInput } from "./placement";

export async function getCheckoutPayment(orderId: string, userId: string) {
  return getCheckoutPaymentUsingDatabase(orderId, userId, getDatabase());
}

export async function placeCheckout(
  input: Parameters<typeof placeCheckoutUsingDatabase>[0],
  user: { id: string; email: string },
) {
  return placeCheckoutUsingDatabase(input, user, getDatabase(), checkoutConfiguration());
}

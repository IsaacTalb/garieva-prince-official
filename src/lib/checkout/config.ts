import "server-only";
import { getPrivateR2BucketName, getR2 } from "@/lib/r2/client";

export function checkoutConfiguration() {
  try {
    const qrUrl = new URL(process.env.CHECKOUT_MMQR_URL ?? "");
    if (qrUrl.protocol !== "https:" || qrUrl.username || qrUrl.password) return null;
    return { qrUrl, deliveryOptions: [{ id: "doorstep", label: "Doorstep delivery", fee: 0 }] };
  } catch {
    return null;
  }
}

export function isCheckoutProofStorageConfigured() {
  try {
    getPrivateR2BucketName();
    getR2();
    return true;
  } catch {
    return false;
  }
}

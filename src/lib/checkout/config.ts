import "server-only";
import { privateObjectBucket } from "@/lib/r2/private-object-bucket";
import { merchantQrSource } from "./qr-source";

export function checkoutConfiguration() {
  const qrSource = merchantQrSource({ CHECKOUT_MMQR_R2_KEY: process.env.CHECKOUT_MMQR_R2_KEY, CHECKOUT_MMQR_URL: process.env.CHECKOUT_MMQR_URL });
  return qrSource ? { qrSource, deliveryOptions: [{ id: "doorstep", label: "Doorstep delivery", fee: 0 }] } : null;
}

export function isCheckoutProofStorageConfigured() {
  try {
    privateObjectBucket();
    return true;
  } catch {
    return false;
  }
}

// Return only coarse states. Never pass the source URL, credentials or bucket
// name to a client component. Presence alone does not prove wallet or R2 access.
export function checkoutSetup() {
  const qr = checkoutConfiguration() ? "configured"
    : process.env.CHECKOUT_MMQR_R2_KEY?.trim() || process.env.CHECKOUT_MMQR_URL?.trim() ? "invalid" : "missing";
  return { qr, proofs: isCheckoutProofStorageConfigured() } as const;
}

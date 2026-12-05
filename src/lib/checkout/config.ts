import "server-only";
export function checkoutConfiguration() {
  try {
    const qrUrl = new URL(process.env.CHECKOUT_MMQR_URL ?? "");
    if (qrUrl.protocol !== "https:" || qrUrl.username || qrUrl.password) return null;
    return { qrUrl, deliveryOptions: [{ id: "doorstep", label: "Doorstep delivery", fee: 0 }] };
  } catch {
    return null;
  }
}

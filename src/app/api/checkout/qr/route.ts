import { checkoutConfiguration } from "@/lib/checkout/config";
import { fetchMerchantQr } from "@/lib/checkout/qr-image";

export async function GET() {
  const config = checkoutConfiguration();
  if (!config) return new Response("Payment QR is unavailable.", { status: 503, headers: { "Cache-Control": "no-store" } });
  return fetchMerchantQr(config.qrUrl);
}

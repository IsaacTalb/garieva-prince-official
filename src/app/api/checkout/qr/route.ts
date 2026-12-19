import { checkoutConfiguration } from "@/lib/checkout/config";
import { loadMerchantQr } from "@/lib/checkout/load-merchant-qr";

export async function GET(request?: Request) {
  const config = checkoutConfiguration();
  if (!config) return new Response("Payment QR is unavailable.", { status: 503, headers: { "Cache-Control": "no-store" } });
  return loadMerchantQr(config.qrSource, request ? new URL(request.url).searchParams.get("download") === "1" : false);
}

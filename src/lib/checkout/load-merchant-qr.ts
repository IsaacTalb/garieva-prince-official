import "server-only";
import { privateObjectBucket } from "@/lib/r2/private-object-bucket";
import { fetchMerchantQr, maxMerchantQrBytes, readMerchantQrFile } from "./qr-image";
import type { MerchantQrSource } from "./qr-source";

export function loadMerchantQr(source: MerchantQrSource, download = false) {
  if (source.type === "https") return fetchMerchantQr(source.url, fetch, download);
  return readMerchantQrFile(source.key, async (key) => {
    const object = await privateObjectBucket().get(key);
    if (!object) return new Response(null, { status: 404 });
    const { body, length, mime } = object;
    if (!length || length > maxMerchantQrBytes) {
      await body.cancel();
      return new Response(null, { status: 502 });
    }
    return new Response(body, { headers: {
      "Content-Type": mime ?? "",
      "Content-Length": String(length),
    } });
  }, download);
}

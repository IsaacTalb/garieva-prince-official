import "server-only";
import { GetObjectCommand } from "@aws-sdk/client-s3";
import { getPrivateR2BucketName, getR2 } from "@/lib/r2/client";
import { fetchMerchantQr, maxMerchantQrBytes, readMerchantQrFile } from "./qr-image";
import type { MerchantQrSource } from "./qr-source";

export function loadMerchantQr(source: MerchantQrSource, download = false) {
  if (source.type === "https") return fetchMerchantQr(source.url, fetch, download);
  return readMerchantQrFile(source.key, async (key) => {
    const object = await getR2().send(new GetObjectCommand({
      Bucket: getPrivateR2BucketName(), Key: key,
    }), { abortSignal: AbortSignal.timeout(5000) });
    if (!object.Body) return new Response(null, { status: 404 });
    const body = object.Body.transformToWebStream();
    if (!object.ContentLength || object.ContentLength > maxMerchantQrBytes) {
      await body.cancel();
      return new Response(null, { status: 502 });
    }
    return new Response(body, { headers: {
      "Content-Type": object.ContentType ?? "",
      "Content-Length": String(object.ContentLength),
    } });
  }, download);
}

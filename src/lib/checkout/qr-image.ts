import { isPaymentProofMime, matchesProofImage, proofImageExtensions } from "./proof-image";
import { merchantQrFileKey } from "./qr-source";

export const maxMerchantQrBytes = 2_000_000;
const unavailable = () => new Response("Payment QR is unavailable.", { status: 502, headers: { "Cache-Control": "no-store" } });

export async function fetchMerchantQr(qrUrl: URL, fetcher: typeof fetch = fetch, download = false) {
  try {
    if (qrUrl.protocol !== "https:" || qrUrl.username || qrUrl.password) return unavailable();
    const source = await fetcher(qrUrl, { redirect: "error", cache: "no-store", signal: AbortSignal.timeout(5000) });
    return validatedQrImage(source, download);
  } catch { return unavailable(); }
}

export async function readMerchantQrFile(key: string, read: (key: string) => Promise<Response>, download = false) {
  if (!merchantQrFileKey(key)) return unavailable();
  try {
    const source = await read(key);
    const expected = /\.jpe?g$/.test(key) ? "image/jpeg" : key.endsWith(".png") ? "image/png" : "image/webp";
    return validatedQrImage(source, download, expected);
  } catch { return unavailable(); }
}

async function validatedQrImage(source: Response, download: boolean, expected?: string) {
  try {
    const type = source.headers.get("content-type")?.split(";")[0].trim().toLowerCase();
    if (source.status !== 200 || !isPaymentProofMime(type) || (expected && type !== expected) || !source.body || Number(source.headers.get("content-length")) > maxMerchantQrBytes) {
      await source.body?.cancel();
      throw new Error("Unexpected QR response");
    }
    const ext = proofImageExtensions[type];
    const reader = source.body.getReader();
    const chunks: Uint8Array[] = [];
    let length = 0;
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      length += value.byteLength;
      if (length > maxMerchantQrBytes) {
        await reader.cancel();
        throw new Error("QR exceeds the size limit");
      }
      chunks.push(value);
    }
    const bytes = new Uint8Array(length);
    let offset = 0;
    for (const chunk of chunks) {
      bytes.set(chunk, offset);
      offset += chunk.byteLength;
    }
    // Reject misleading content types and visibly truncated image containers.
    // Merchant identity and scannability still require a controlled wallet test.
    if (length < 24 || !matchesProofImage(bytes, type)
      || (type === "image/png" && String.fromCharCode(...bytes.slice(-8, -4)) !== "IEND")
      || (type === "image/jpeg" && (bytes.at(-2) !== 0xff || bytes.at(-1) !== 0xd9))
      || (type === "image/webp" && new DataView(bytes.buffer).getUint32(4, true) + 8 !== length)) {
      throw new Error("Invalid QR image");
    }
    return new Response(bytes, { headers: {
      "Content-Type": type,
      "Content-Disposition": `${download ? "attachment" : "inline"}; filename="garieva-prince-mmqr.${ext}"`,
      "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff",
    } });
  } catch { return unavailable(); }
}

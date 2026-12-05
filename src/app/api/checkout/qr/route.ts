import { checkoutConfiguration } from "@/lib/checkout/config";

export async function GET() {
  const config = checkoutConfiguration();
  if (!config) return new Response("Payment QR is unavailable.", { status: 503 });

  try {
    const source = await fetch(config.qrUrl, { redirect: "error", signal: AbortSignal.timeout(5000) });
    const type = source.headers.get("content-type")?.split(";")[0];
    const ext = type === "image/png" ? "png" : type === "image/jpeg" ? "jpg" : type === "image/webp" ? "webp" : null;
    if (!source.ok || !ext || !source.body) throw new Error("Unexpected QR response");
    const reader = source.body.getReader();
    const chunks: Uint8Array[] = [];
    let length = 0;
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      length += value.byteLength;
      if (length > 2_000_000) {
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
    return new Response(bytes, { headers: {
      "Content-Type": type!,
      "Content-Disposition": `inline; filename="garieva-prince-mmqr.${ext}"`,
      "Cache-Control": "public, max-age=300",
      "X-Content-Type-Options": "nosniff",
    } });
  } catch {
    return new Response("Payment QR is unavailable.", { status: 502 });
  }
}

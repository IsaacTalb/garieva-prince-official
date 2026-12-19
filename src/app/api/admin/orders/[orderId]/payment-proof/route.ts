import { z } from "zod";
import { AccessError } from "@/lib/auth/session";
import { requireAdminCapability } from "@/lib/auth/admin-capabilities";
import { getDatabase } from "@/lib/db/d1/client";
import { getCheckoutProof } from "@/lib/checkout/payment-proof";
import { isPaymentProofMime, proofImageExtensions } from "@/lib/checkout/proof-image";
import { privateObjectBucket } from "@/lib/r2/private-object-bucket";

const privateHeaders = {
  "Cache-Control": "private, no-store",
  "X-Content-Type-Options": "nosniff",
  "Content-Security-Policy": "default-src 'none'; sandbox",
  "Cross-Origin-Resource-Policy": "same-origin",
};

export async function GET(request: Request, { params }: { params: Promise<{ orderId: string }> }) {
  try {
    await requireAdminCapability("payment:review");
    const { orderId } = await params;
    if (!z.uuid().safeParse(orderId).success) return new Response(null, { status: 404, headers: privateHeaders });
    const proof = await getCheckoutProof(getDatabase(), orderId);
    if (!proof || !isPaymentProofMime(proof.content_type)) return new Response(null, { status: 404, headers: privateHeaders });
    if (new URL(request.url).searchParams.get("revision") !== String(proof.revision)) {
      return new Response("The screenshot changed. Reload the order to view the current screenshot.", { status: 409, headers: privateHeaders });
    }
    const key = String(proof.object_key);
    const prefix = `checkout-proofs/${orderId}/`;
    const extension = proofImageExtensions[proof.content_type];
    if (!key.startsWith(prefix) || !key.endsWith(`.${extension}`) || !z.uuid().safeParse(key.slice(prefix.length, -extension.length - 1)).success) {
      return new Response(null, { status: 404, headers: privateHeaders });
    }
    const object = await privateObjectBucket().get(key);
    if (!object || object.length !== Number(proof.byte_length) || object.mime !== proof.content_type) {
      await object?.body.cancel();
      return new Response(null, { status: 404, headers: privateHeaders });
    }
    return new Response(object.body, { headers: {
      ...privateHeaders, "Content-Type": proof.content_type, "Content-Length": String(proof.byte_length),
      "Content-Disposition": `inline; filename="payment-proof.${extension}"`,
    } });
  } catch (error) {
    if (error instanceof AccessError) return new Response(null, { status: error.status, headers: privateHeaders });
    if (error instanceof Error && (error.name === "NoSuchKey" || error.name === "NotFound")) {
      return new Response(null, { status: 404, headers: privateHeaders });
    }
    console.error("Checkout payment proof could not be read.");
    return new Response("Payment proof is unavailable.", { status: 503, headers: privateHeaders });
  }
}

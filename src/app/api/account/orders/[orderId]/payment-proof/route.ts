import { browserFacingRequestOrigin, isCrossOriginWrite } from "@/lib/auth/request-origin";
import { DeleteObjectCommand, PutObjectCommand } from "@aws-sdk/client-s3";
import { z } from "zod";
import { AccessError, requireUser } from "@/lib/auth/session";
import { getDatabase } from "@/lib/db/d1/client";
import { getR2, getPrivateR2BucketName } from "@/lib/r2/client";
import { getOwnedCheckoutProofOrder, saveOwnedCheckoutProof } from "@/lib/checkout/payment-proof";
import { isPaymentProofMime, matchesProofImage, maxPaymentProofBytes } from "@/lib/checkout/proof-image";
import { limitedBytes, MediaError } from "@/lib/admin/product-gallery-validation";

const headers = { "Cache-Control": "private, no-store" };
const errorResponse = (error: string, status: number) => Response.json({ error }, { status, headers });

export async function POST(request: Request, { params }: { params: Promise<{ orderId: string }> }) {
  try {
    if (isCrossOriginWrite(request.method, request.headers, browserFacingRequestOrigin(request.url, request.headers))
      || request.headers.get("sec-fetch-site") === "cross-site") {
      return errorResponse("Cross-origin request denied.", 403);
    }
    const user = await requireUser();
    const { orderId } = await params;
    if (!z.uuid().safeParse(orderId).success) return errorResponse("Order not found.", 404);
    const db = getDatabase();
    const order = await getOwnedCheckoutProofOrder(db, orderId, user.id);
    if (!order) return errorResponse("Order not found.", 404);
    if (order.submitted_at && !order.replacement_requested_at) return Response.json({ submittedAt: order.submitted_at }, { headers });
    if (order.status !== "pending" || order.payment_status !== "pending") {
      return errorResponse("This order is no longer awaiting payment proof.", 409);
    }
    const revision = request.headers.get("x-payment-proof-revision");
    const expectedRevision = revision !== null && /^[1-9]\d{0,15}$/.test(revision) ? Number(revision) : undefined;
    if (order.replacement_requested_at && order.revision !== expectedRevision) {
      return errorResponse("Reload My Orders before uploading the replacement screenshot.", 409);
    }
    const type = request.headers.get("content-type");
    if (!isPaymentProofMime(type)) return errorResponse("Choose a JPG, PNG, or WebP image.", 415);
    const bytes = await limitedBytes(request, maxPaymentProofBytes);
    if (!matchesProofImage(bytes, type)) return errorResponse("Choose a valid JPG, PNG, or WebP image.", 415);
    const client = getR2();
    const Bucket = getPrivateR2BucketName();
    const submittedAt = await saveOwnedCheckoutProof({ db, orderId, userId: user.id, contentType: type, bytes, revision: expectedRevision,
      storage: {
        async put(Key, ContentType, Body) {
          await client.send(new PutObjectCommand({ Bucket, Key, ContentType, Body, ContentLength: Body.byteLength, CacheControl: "private, no-store" }));
        },
        async remove(Key) { await client.send(new DeleteObjectCommand({ Bucket, Key })); },
      },
    });
    if (!submittedAt) return errorResponse("The order changed. Reload My Orders before uploading again.", 409);
    return Response.json({ submittedAt }, { status: 201, headers });
  } catch (error) {
    if (error instanceof AccessError) return errorResponse(error.message, error.status);
    if (error instanceof MediaError) return errorResponse("Choose an image no larger than 5 MiB.", error.status);
    console.error("Checkout payment proof could not be saved.");
    return errorResponse("Could not save your screenshot. Your pending order is still in My Orders; you can retry there.", 503);
  }
}

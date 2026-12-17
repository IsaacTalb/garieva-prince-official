import { browserFacingRequestOrigin, isCrossOriginWrite } from "@/lib/auth/request-origin";
import { adminError, adminMutation, adminSuccess } from "@/lib/admin/api-response";
import { z } from "zod";
import { AccessError } from "@/lib/auth/session";
import { requireAdminCapability } from "@/lib/auth/admin-capabilities";
import { getDatabase } from "@/lib/db/d1/client";
import { getPaymentReview, notifyVerifiedOrder } from "@/lib/checkout/review";
import { requestProofReplacement } from "@/lib/checkout/payment-proof";
import { proofReplacementReasons } from "@/lib/checkout/proof-image";
import { approveCheckoutPayment, cancelCheckoutOrder } from "@/lib/checkout/review-actions";

const orderId = z.string().min(1).max(255);
const proofRevision = z.number().int().min(1).max(Number.MAX_SAFE_INTEGER);
const input = z.discriminatedUnion("action", [
  z.strictObject({
    action: z.literal("approve"), orderId, proofRevision: proofRevision.optional(),
    amount: z.number().int().min(1),
    note: z.string().trim().min(1).max(80),
    transaction: z.string().trim().min(3).max(120),
    deliveryFee: z.number().int().min(0).max(100_000_000),
    courier: z.string().trim().max(100),
    tracking: z.string().trim().max(120),
  }),
  z.strictObject({ action: z.literal("request_replacement"), orderId, proofRevision, reason: z.enum(proofReplacementReasons) }),
  z.strictObject({ action: z.literal("cancel"), orderId, reason: z.string().trim().min(3).max(300) }),
  z.strictObject({ action: z.literal("retry_email"), orderId }),
]);

export async function POST(request: Request) {
  try {
    if (isCrossOriginWrite(request.method, request.headers, browserFacingRequestOrigin(request.url, request.headers))
      || request.headers.get("sec-fetch-site") === "cross-site") {
      return adminError("Cross-origin request denied.", 403);
    }
    const admin = await requireAdminCapability("payment:review");
    const parsed = input.safeParse(await request.json().catch(() => null));
    if (!parsed.success) return adminError("Review the submitted payment fields.", 400);
    const data = parsed.data;
    const order = await getPaymentReview(data.orderId);
    if (!order) return adminError("Checkout order not found.", 404);
    if (data.action === "retry_email") {
      const email = await notifyVerifiedOrder(data.orderId, admin.id);
      if (email === "unchanged") return adminSuccess("The email is already sent or being processed.", { email });
      return adminMutation({
        admin_user_id: admin.id, action: "updated", entity_type: "checkout_order", entity_id: data.orderId,
        summary: email === "sent" ? "Retried and sent an order confirmation." : "Retried an order confirmation; delivery failed.",
      }, email === "sent" ? "Confirmation email sent." : "Confirmation email delivery failed.", { email });
    }
    if (order.status !== "pending" || order.payment_status !== "pending") {
      return adminError("This payment has already been reviewed.", 409);
    }

    const db = getDatabase();
    if (data.action === "request_replacement") {
      const requested = await requestProofReplacement(db, data.orderId, data.proofRevision, data.reason);
      if (!requested) return adminError("The payment or screenshot changed. Reload the order.", 409);
      return adminMutation({
        admin_user_id: admin.id, action: "updated", entity_type: "checkout_order", entity_id: data.orderId,
        summary: "Requested a replacement payment screenshot.",
      }, "Replacement requested in My Orders. Payment status has not changed.", { id: data.orderId });
    }
    if (data.action === "cancel") {
      const cancelled = await cancelCheckoutOrder(db, data.orderId, admin.id, data.reason);
      if (!cancelled) return adminError("This payment has already been reviewed.", 409);
      return adminMutation({
        admin_user_id: admin.id, action: "updated", entity_type: "checkout_order", entity_id: data.orderId,
        summary: "Cancelled an unpaid order and released stock.",
      }, "Order cancelled.", { id: data.orderId });
    }

    const approval = await approveCheckoutPayment(db, order, admin.id, data);
    if (approval === "mismatch") {
      return adminError("The received amount and bank note must match this order.", 409);
    }
    if (approval === "proof-changed") return adminError("The screenshot changed or needs replacement. Reload the order and review the current screenshot.", 409);
    if (approval === "proof-required") return adminError("The buyer hasn’t uploaded payment proof yet.", 409);
    if (approval === "duplicate-transaction") {
      return adminError("That bank transaction has already been matched to an order.", 409);
    }
    if (approval !== "approved") {
      return adminError("This payment has already been reviewed.", 409);
    }
    // The payment has committed; email failure must not report the payment as unsaved.
    const email = await notifyVerifiedOrder(data.orderId, admin.id).catch(() => {
      console.error("The verified order confirmation could not be completed.");
      return "failed" as const;
    });
    return adminMutation({
      admin_user_id: admin.id, action: "updated", entity_type: "checkout_payment", entity_id: data.orderId,
      summary: "Verified a checkout payment.",
    }, email === "failed" ? "Payment verified. Email delivery failed." : "Payment verified.", { email });
  } catch (error) {
    if (error instanceof AccessError) return adminError(error.message, error.status);
    if (error instanceof Error && /checkout_orders\.verified_transaction/.test(error.message)) {
      return adminError("That bank transaction has already been matched to an order.", 409);
    }
    console.error("Payment review failed.");
    return adminError("Payment review could not be completed. Reload the order before retrying.", 500);
  }
}

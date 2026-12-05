import { z } from "zod";
import { AccessError, requireAdmin } from "@/lib/auth/session";
import { getDatabase } from "@/lib/db/d1/client";
import { getPaymentReview, notifyVerifiedOrder } from "@/lib/checkout/review";
import { approveCheckoutPayment, cancelCheckoutOrder } from "@/lib/checkout/review-actions";

const orderId = z.string().min(1).max(255);
const input = z.discriminatedUnion("action", [
  z.strictObject({
    action: z.literal("approve"), orderId,
    amount: z.number().int().min(1),
    note: z.string().trim().min(1).max(80),
    transaction: z.string().trim().min(3).max(120),
    deliveryFee: z.number().int().min(0).max(100_000_000),
    courier: z.string().trim().max(100),
    tracking: z.string().trim().max(120),
  }),
  z.strictObject({ action: z.literal("cancel"), orderId, reason: z.string().trim().min(3).max(300) }),
  z.strictObject({ action: z.literal("retry_email"), orderId }),
]);

export async function POST(request: Request) {
  try {
    const admin = await requireAdmin();
    const parsed = input.safeParse(await request.json().catch(() => null));
    if (!parsed.success) return Response.json({ error: "Review the submitted payment fields." }, { status: 400 });
    const data = parsed.data;
    const order = await getPaymentReview(data.orderId);
    if (!order) return Response.json({ error: "Checkout order not found." }, { status: 404 });
    if (data.action === "retry_email") return Response.json({ email: await notifyVerifiedOrder(data.orderId, admin.id) });
    if (order.status !== "pending" || order.payment_status !== "pending") {
      return Response.json({ error: "This payment has already been reviewed." }, { status: 409 });
    }

    const db = getDatabase();
    if (data.action === "cancel") {
      const cancelled = await cancelCheckoutOrder(db, data.orderId, admin.id, data.reason);
      if (!cancelled) return Response.json({ error: "This payment has already been reviewed." }, { status: 409 });
      return Response.json({ success: true });
    }

    const approval = await approveCheckoutPayment(db, order, admin.id, data);
    if (approval === "mismatch") {
      return Response.json({ error: "The received amount and bank note must match this order." }, { status: 409 });
    }
    if (approval === "duplicate-transaction") {
      return Response.json({ error: "That bank transaction has already been matched to an order." }, { status: 409 });
    }
    if (approval !== "approved") {
      return Response.json({ error: "This payment has already been reviewed." }, { status: 409 });
    }
    return Response.json({ success: true, email: await notifyVerifiedOrder(data.orderId, admin.id) });
  } catch (error) {
    if (error instanceof AccessError) return Response.json({ error: error.message }, { status: error.status });
    if (error instanceof Error && /checkout_orders\.verified_transaction/.test(error.message)) {
      return Response.json({ error: "That bank transaction has already been matched to an order." }, { status: 409 });
    }
    console.error("Payment review failed.");
    return Response.json({ error: "Payment review could not be completed. Reload the order before retrying." }, { status: 500 });
  }
}

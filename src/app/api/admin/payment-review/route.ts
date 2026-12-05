import { z } from "zod";
import { AccessError, requireAdmin } from "@/lib/auth/session";
import { getDatabase } from "@/lib/db/d1/client";
import { getPaymentReview, notifyVerifiedOrder } from "@/lib/checkout/review";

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
      const [updated] = await db.batch([
        { query: "UPDATE orders SET status='cancelled', payment_status='rejected' WHERE id=? AND status='pending' AND payment_status='pending'", params: [data.orderId] },
        { query: "UPDATE payments SET status='rejected', reviewed_by=?, reviewed_at=datetime('now'), admin_notes=? WHERE order_id=? AND changes()=1", params: [admin.id, data.reason, data.orderId] },
        { query: "INSERT INTO audit_logs (id,actor_user_id,entity_type,entity_id,action) SELECT ?,?,'order',?,'payment_cancelled' WHERE changes()=1", params: [crypto.randomUUID(), admin.id, data.orderId] },
      ]);
      if (!updated) return Response.json({ error: "This payment has already been reviewed." }, { status: 409 });
      return Response.json({ success: true });
    }

    if (Number(order.amount) !== data.amount || order.payment_note !== data.note) {
      return Response.json({ error: "The received amount and bank note must match this order." }, { status: 409 });
    }
    const [verified] = await db.batch([
      {
        query: `UPDATE checkout_orders SET verified_transaction=?, delivery_fee=?
                WHERE order_id=? AND verified_transaction IS NULL AND EXISTS (
                  SELECT 1 FROM orders WHERE id=? AND status='pending' AND payment_status='pending'
                )`,
        params: [data.transaction, data.deliveryFee, data.orderId, data.orderId],
      },
      { query: "UPDATE orders SET status='paid', payment_status='approved', courier=?, tracking_number=? WHERE id=? AND changes()=1", params: [data.courier || null, data.tracking || null, data.orderId] },
      { query: "UPDATE payments SET status='approved', reviewed_by=?, reviewed_at=datetime('now') WHERE order_id=? AND changes()=1", params: [admin.id, data.orderId] },
      { query: "INSERT INTO audit_logs (id,actor_user_id,entity_type,entity_id,action) SELECT ?,?,'order',?,'payment_approved' WHERE changes()=1", params: [crypto.randomUUID(), admin.id, data.orderId] },
      { query: "UPDATE product_items SET status='sold', updated_at=datetime('now') WHERE status='reserved' AND changes()=1 AND id IN (SELECT product_item_id FROM order_items WHERE order_id=?)", params: [data.orderId] },
    ]);
    if (!verified) return Response.json({ error: "This payment has already been reviewed." }, { status: 409 });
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

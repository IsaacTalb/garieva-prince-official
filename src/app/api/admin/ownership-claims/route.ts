import { adminError, adminMutation } from "@/lib/admin/api-response";
import { z } from "zod";
import { AccessError, requireAdmin } from "@/lib/auth/session";
import { getDatabase } from "@/lib/db/d1/client";
import {
  generateClaimCode,
  invalidateClaimCode,
} from "@/lib/db/d1/ownership_claim_codes";
import { sendOwnershipClaimCodeEmail } from "@/lib/email/brevo";

const issueClaimCodeSchema = z.strictObject({
  orderId: z.string().trim().min(1).max(255),
  productItemId: z.string().trim().min(1).max(255),
});

export async function POST(request: Request) {
  try {
    const admin = await requireAdmin();
    let body: unknown;
    try {
      body = await request.json();
    } catch {
      return adminError("Invalid request.", 400);
    }

    const parsed = issueClaimCodeSchema.safeParse(body);
    if (!parsed.success) {
      return adminError("Invalid order or item.", 400);
    }

    const db = getDatabase();
    const [orderItem] = await db`
      SELECT
        o.customer_email,
        o.customer_name,
        pi.id AS product_item_id,
        pi.serial_number,
        p.name AS product_name,
        pv.size
      FROM orders o
      JOIN order_items oi ON oi.order_id = o.id
      JOIN product_items pi ON pi.id = oi.product_item_id
      JOIN products p ON p.id = pi.product_id
      LEFT JOIN product_variants pv ON pv.id = pi.variant_id
      JOIN payments payment
        ON payment.order_id = o.id AND payment.status = 'approved'
      WHERE o.id = ${parsed.data.orderId}
        AND pi.id = ${parsed.data.productItemId}
        AND o.status IN ('paid', 'processing', 'shipped', 'delivered')
        AND o.payment_status = 'approved'
              AND NOT EXISTS (SELECT 1 FROM checkout_unsettled_cod pending WHERE pending.order_id=o.id)
      LIMIT 1
    `;
    if (!orderItem) {
      return adminError("No approved order allocation exists for that item.", 409);
    }

    const claim = await generateClaimCode(
      String(orderItem.product_item_id),
      parsed.data.orderId,
      admin.id,
    );
    try {
      await sendOwnershipClaimCodeEmail({
        to: [{
          email: String(orderItem.customer_email),
          name: String(orderItem.customer_name),
        }],
        productName: String(orderItem.product_name),
        size: orderItem.size == null ? null : String(orderItem.size),
        serial: String(orderItem.serial_number),
        code: claim.code,
        expiresAt: claim.expires_at,
      });
    } catch (error) {
      await invalidateClaimCode(claim.id);
      throw error;
    }

    return adminMutation({
      admin_user_id: admin.id, action: "created", entity_type: "ownership_claim", entity_id: claim.id,
      summary: "Issued an ownership claim code.",
    }, "Owner Code emailed.");
  } catch (error) {
    if (error instanceof AccessError) {
      return adminError("Administrator access is required.", error.status);
    }
    console.error("Could not issue ownership claim code.");
    return adminError("The ownership code could not be issued. Please try again.", 500);
  }
}

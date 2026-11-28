import { AccessError, requireAdmin } from "@/lib/auth/session";
import { getDatabase } from "@/lib/db/d1/client";

function approvalError(error: unknown) {
  if (error instanceof AccessError) {
    return Response.json({ error: "Admin access required." }, { status: error.status });
  }
  console.error("Payment approval endpoint failed.");
  return Response.json({ error: "Payment approval is unavailable." }, { status: 500 });
}

export async function POST() {
  try {
    await requireAdmin();
    // The legacy write path had no proof validation and does not match the current orders schema.
    return Response.json({ error: "Store payment approval is not available." }, { status: 501 });
  } catch (error) {
    return approvalError(error);
  }
}

export async function GET() {
  try {
    await requireAdmin();
    const db = getDatabase();
    const [stats] = await db`
      SELECT COUNT(*) AS total_orders,
             COALESCE(SUM(CASE WHEN status = 'paid' THEN 1 ELSE 0 END), 0) AS paid_count,
             COALESCE(SUM(CASE WHEN status = 'pending_payment' THEN 1 ELSE 0 END), 0) AS pending_count
      FROM orders
    `;
    return Response.json({ stats }, { headers: { "Cache-Control": "private, no-store" } });
  } catch (error) {
    return approvalError(error);
  }
}

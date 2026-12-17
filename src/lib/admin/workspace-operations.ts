import "server-only";
import { z } from "zod";
import type { getDatabase } from "@/lib/db/d1/client";

const id = z.string().min(1).max(255);
const stock = z.number().int().min(0).max(1_000_000);
const trackingText = z.string().trim().min(2).max(100);

export const operation = z.discriminatedUnion("action", [
  z.strictObject({ action: z.literal("product_stock"), id, stock, expectedStock: stock }),
  z.strictObject({ action: z.literal("variant_stock"), id, stock, expectedStock: stock }),
  z.strictObject({
    action: z.literal("tracking"), id, courier: trackingText, trackingNumber: trackingText,
    expectedCourier: z.string().max(100).nullable(), expectedTracking: z.string().max(120).nullable(),
  }),
  z.strictObject({
    action: z.literal("create_category"),
    name: z.string().trim().min(1).max(100),
    slug: z.string().max(100).optional(),
  }),
]);

type Database = Pick<ReturnType<typeof getDatabase>, "batch">;
type Input = z.infer<typeof operation>;

// Both writes in the transactional batch use the same guard. A checkout or
// another operator changing the quantity invalidates the pending absolute edit.
export async function saveStock(
  db: Database, actor: string, input: Extract<Input, { action: "product_stock" | "variant_stock" }>,
  restricted: boolean,
) {
  const product = input.action === "product_stock";
  const table = product ? "products" : "product_variants";
  const editable = product ? "catalog_removed_at IS NULL" :
    "EXISTS (SELECT 1 FROM products WHERE id=product_variants.product_id AND catalog_removed_at IS NULL)";
  const stockRoom = product
    ? "NOT EXISTS (SELECT 1 FROM product_variants WHERE product_id=products.id)"
    : "is_active = 1";
  const guard = `id = ? AND stock = ? AND ${editable}${restricted ? " AND " + stockRoom : ""}`;
  const expected = [input.id, input.expectedStock];
  const [, updated] = await db.batch([
    {
      query: `
        INSERT INTO audit_logs (id, actor_user_id, entity_type, entity_id, action, before_json, after_json)
        SELECT ?, ?, ?, id, 'stock_updated', json_object('stock', stock), json_object('stock', ?)
        FROM ${table} WHERE ${guard}
      `,
      params: [crypto.randomUUID(), actor, input.action, input.stock, ...expected],
    },
    { query: `UPDATE ${table} SET stock = ? WHERE ${guard}`, params: [input.stock, ...expected] },
  ]);
  return updated === 1;
}

// Recording a label during packing is not authorization to ship. The existing
// challan workflow alone moves an approved order from packing to shipped.
export async function savePackingLabel(db: Database, actor: string, input: Extract<Input, { action: "tracking" }>) {
  const guard = `id = ? AND payment_status = 'approved' AND status IN ('paid','processing')
    AND courier IS ? AND tracking_number IS ?`;
  const expected = [input.id, input.expectedCourier, input.expectedTracking];
  const [, updated] = await db.batch([
    {
      query: `
        INSERT INTO audit_logs (id, actor_user_id, entity_type, entity_id, action, before_json, after_json)
        SELECT ?, ?, 'order', id, 'tracking_updated',
          json_object('courier', courier, 'tracking', tracking_number),
          json_object('courier', ?, 'tracking', ?)
        FROM orders WHERE ${guard}
      `,
      params: [crypto.randomUUID(), actor, input.courier, input.trackingNumber, ...expected],
    },
    {
      query: `UPDATE orders SET courier = ?, tracking_number = ?, updated_at = datetime('now') WHERE ${guard}`,
      params: [input.courier, input.trackingNumber, ...expected],
    },
  ]);
  return updated === 1;
}

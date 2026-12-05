import { z } from "zod";
import { AccessError, requireAdmin } from "@/lib/auth/session";
import { getDatabase } from "@/lib/db/d1/client";

const identifier = z.string().min(1).max(255);
const stock = z.number().int().min(0).max(1_000_000);
const operation = z.discriminatedUnion("action", [
  z.strictObject({ action: z.literal("product_stock"), id: identifier, stock }),
  z.strictObject({ action: z.literal("variant_stock"), id: identifier, stock }),
  z.strictObject({
    action: z.literal("create_category"),
    name: z.string().trim().min(1).max(100),
    slug: z.string().trim().min(1).max(100).regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/),
  }),
]);

export async function POST(request: Request) {
  try {
    const admin = await requireAdmin();
    const parsed = operation.safeParse(await request.json().catch(() => null));
    if (!parsed.success) return Response.json({ error: "Check the submitted details." }, { status: 400 });

    const db = getDatabase();
    const input = parsed.data;
    if (input.action === "create_category") {
      const categoryId = crypto.randomUUID();
      const [created] = await db.batch([
        {
          query: "INSERT INTO categories (id, name, slug) VALUES (?, ?, ?) ON CONFLICT(slug) DO NOTHING",
          params: [categoryId, input.name, input.slug],
        },
        {
          query: `
            INSERT INTO audit_logs (id, actor_user_id, entity_type, entity_id, action, after_json)
            SELECT ?, ?, 'category', id, 'category_created', ? FROM categories WHERE id = ?
          `,
          params: [crypto.randomUUID(), admin.id, JSON.stringify({ name: input.name, slug: input.slug }), categoryId],
        },
      ]);
      if (!created) return Response.json({ error: "That category slug already exists." }, { status: 409 });
    } else {
      // The table comes exclusively from the validated action, never from client-supplied SQL.
      const table = input.action === "product_stock" ? "products" : "product_variants";
      const [updated] = await db.batch([
        {
          query: `
            INSERT INTO audit_logs (id, actor_user_id, entity_type, entity_id, action, before_json, after_json)
            SELECT ?, ?, ?, id, 'stock_updated', json_object('stock', stock), json_object('stock', ?)
            FROM ${table} WHERE id = ?
          `,
          params: [crypto.randomUUID(), admin.id, input.action, input.stock, input.id],
        },
        { query: `UPDATE ${table} SET stock = ? WHERE id = ?`, params: [input.stock, input.id] },
      ]);
      if (!updated) return Response.json({ error: "That stock record was not found." }, { status: 404 });
    }

    return Response.json({ success: true });
  } catch (error) {
    if (error instanceof AccessError) return Response.json({ error: error.message }, { status: error.status });
    console.error("Admin operation failed.");
    return Response.json({ error: "The change could not be saved." }, { status: 500 });
  }
}

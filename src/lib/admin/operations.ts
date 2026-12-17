import "server-only";
import { z } from "zod";

type AdminDatabase = (
  strings: TemplateStringsArray,
  ...values: unknown[]
) => Record<string, unknown>[] | Promise<Record<string, unknown>[]>;

export const adminSections = {
  categories: { title: "Categories", columns: ["Name", "Slug", "Visibility"], table: "categories" },
  collections: { title: "Collections", columns: ["Name", "Slug", "Status"], table: "collections" },
  drops: { title: "New Drops", columns: ["Name", "Status", "Opens"], table: "drops" },
  products: { title: "Products", columns: ["Name", "Slug", "Price (MMK)", "Stock", "Visibility"], table: "products" },
  inventory: { title: "Inventory", columns: ["Product", "URL handle", "Variant", "Stock", "Visibility"], table: "product_variants" },
  customers: { title: "Customers", columns: ["Name", "Email", "Verified at"], table: "users" },
  payments: { title: "Payments", columns: ["Order", "Method", "Amount (MMK)", "Status"], table: "payments" },
  admins: { title: "Admins", columns: ["Email", "Role"], table: "admins" },
  users: { title: "Users", columns: ["Name", "Email", "Created"], table: "users" },
  transfers: { title: "Ownership transfers", columns: ["Serial", "Sender", "Recipient", "Status", "Requested"], table: "ownership_transfers" },
} as const;

export type AdminSection = keyof typeof adminSections;

const recordSelect: Record<AdminSection, string> = {
  categories: `SELECT id, name, slug, CASE is_active WHEN 1 THEN 'Active' ELSE 'Hidden' END AS visibility, is_active FROM categories`,
  collections: `SELECT id, name, slug, status, description FROM collections WHERE deleted_at IS NULL`,
  drops: `SELECT id, name, status, opens_at, slug, description FROM drops WHERE deleted_at IS NULL`,
  products: `SELECT id, name, slug, price,
      COALESCE((SELECT sum(CASE WHEN v.is_active=1 THEN v.stock ELSE 0 END)
        FROM product_variants v WHERE v.product_id=products.id), stock) AS stock,
      CASE is_active WHEN 1 THEN 'Visible' ELSE 'Hidden' END AS visibility, description, is_active,
      EXISTS(SELECT 1 FROM product_variants v WHERE v.product_id=products.id) AS has_variants
      FROM products WHERE catalog_removed_at IS NULL`,
  inventory: `SELECT variant.id, product.name, product.slug, trim(COALESCE(variant.color_name, '') || ' ' || COALESCE(variant.size, '')) AS variant,
             variant.stock, CASE variant.is_active WHEN 1 THEN 'Visible' ELSE 'Hidden' END AS visibility,
             variant.is_active, variant.product_id, variant.size, variant.color_name, variant.color_hex, variant.price
      FROM product_variants variant JOIN products product ON product.id = variant.product_id
      WHERE product.catalog_removed_at IS NULL`,
  customers: `SELECT id, name, email, email_verified_at FROM users WHERE EXISTS (SELECT 1 FROM orders WHERE orders.user_id = users.id)`,
  payments: `SELECT orders.id, orders.order_number, payment.method, payment.amount, payment.status
      FROM payments payment JOIN orders ON orders.id = payment.order_id`,
  admins: `SELECT admins.id, users.email, admins.role FROM admins JOIN users ON users.id = admins.user_id`,
  users: `SELECT id, name, email, created_at FROM users`,
  transfers: `SELECT transfer.id, item.serial_number, sender.email AS sender_email,
             recipient.email AS recipient_email, transfer.status, transfer.created_at
      FROM ownership_transfers transfer
      JOIN product_items item ON item.id = transfer.product_item_id
      JOIN users sender ON sender.id = transfer.from_user_id
      JOIN users recipient ON recipient.id = transfer.recipient_user_id`,
};
async function storageReady(db: AdminDatabase, section: AdminSection) {
  const [table] = await db`SELECT 1 FROM sqlite_master WHERE name = ${adminSections[section].table} AND type = 'table'`;
  if (!table) return false;
  if (section === "inventory") {
    const columns = await db`PRAGMA table_info(product_variants)`;
    return columns.some(column => column.name === "is_active");
  }
  return true;
}
function runQuery(db: AdminDatabase, sql: string, params: unknown[]) {
  const parts = sql.split("?");
  return db(Object.assign(parts, { raw: parts.slice() }) as unknown as TemplateStringsArray, ...params);
}
export async function getAdminSectionRecords(db: AdminDatabase, section: AdminSection) {
  if (!await storageReady(db, section)) return null;
  return runQuery(db, `${recordSelect[section]} ORDER BY id LIMIT 100`, []);
}

export const recordQuerySchema = z.object({
  q: z.string().trim().max(100).catch(""),
  page: z.coerce.number().int().min(1).max(100000).catch(1),
  sort: z.enum(["name", "id", "price", "stock", "status", "amount", "created_at", "opens_at", "slug", "visibility"]).catch("name"),
  visibility: z.enum(["all", "visible", "hidden"]).catch("all"),
  stock: z.enum(["all", "in-stock", "out-of-stock", "low-stock"]).catch("all"),
  status: z.enum(["all", "draft", "published", "scheduled", "active", "closed", "archived"]).catch("all"),
  direction: z.enum(["asc", "desc"]).catch("asc"),
});
export type RecordQuery = z.infer<typeof recordQuerySchema>;
const searchColumns: Record<AdminSection, readonly string[]> = {
  categories: ["name", "slug"], collections: ["name", "slug", "status"],
  drops: ["name", "slug", "status"], products: ["name", "slug"],
  inventory: ["name", "slug", "variant"], customers: ["name", "email"],
  payments: ["order_number", "status"], admins: ["email", "role"],
  users: ["name", "email"], transfers: ["serial_number", "status"],
};
export const recordSorts: Record<AdminSection, readonly string[]> = {
  categories: ["name", "slug", "visibility", "id"], collections: ["name", "slug", "status", "id"], drops: ["name", "status", "opens_at", "id"],
  products: ["name", "slug", "price", "stock", "visibility", "id"], inventory: ["name", "slug", "stock", "price", "visibility", "id"],
  customers: ["name", "id"], payments: ["name", "amount", "status", "id"], admins: ["name", "id"],
  users: ["name", "created_at", "id"], transfers: ["name", "created_at", "status", "id"],
};
/** Authorized page callers only; SQL definitions and identifiers are code-owned. */
export async function getAdminRecordPage(db: AdminDatabase, section: AdminSection, input: unknown) {
  const query = recordQuerySchema.parse(input);
  const pageSize = 25;
  if (!await storageReady(db, section)) return { records: null, total: 0, page: 1, pageSize, query };
  const fields = searchColumns[section];
  const pattern = `%${query.q.replace(/[\\%_]/g, "\\$&")}%`;
  const predicates = [`(${fields.map(field => `COALESCE(${field}, '') LIKE ? ESCAPE '\\'`).join(" OR ")})`];
  const bindings: unknown[] = fields.map(() => pattern);
  if (["products", "inventory", "categories"].includes(section) && query.visibility !== "all") {
    predicates.push("is_active = ?"); bindings.push(query.visibility === "visible" ? 1 : 0);
  }
  if (["collections", "drops"].includes(section) && query.status !== "all") {
    predicates.push("status = ?"); bindings.push(query.status);
  }
  if (["products", "inventory"].includes(section) && query.stock !== "all") {
    predicates.push(query.stock === "in-stock" ? "stock > 0" : query.stock === "out-of-stock" ? "stock = 0" : "stock <= 2");
  }
  const base = `FROM (${recordSelect[section]}) records WHERE ${predicates.join(" AND ")}`;
  const count = await runQuery(db, `SELECT COUNT(*) AS total ${base}`, bindings);
  const total = Number(count[0]?.total ?? 0);
  const page = Math.min(query.page, Math.max(1, Math.ceil(total / pageSize)));
  const requested = recordSorts[section].includes(query.sort) ? query.sort : "name";
  const sort = requested === "name" ? fields[0] : requested;
  const records = await runQuery(db, `SELECT * ${base} ORDER BY ${sort} ${query.direction.toUpperCase()}, id ASC LIMIT ? OFFSET ?`, [...bindings, pageSize, (page - 1) * pageSize]);
  return { records, total, page, pageSize, query };
}

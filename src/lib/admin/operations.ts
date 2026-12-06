import "server-only";

type AdminDatabase = (
  strings: TemplateStringsArray,
  ...values: unknown[]
) => Record<string, unknown>[] | Promise<Record<string, unknown>[]>;

export const adminSections = {
  categories: { title: "Categories", columns: ["Name", "Slug", "Visibility"], table: "categories" },
  collections: { title: "Collections", columns: ["Name", "Slug", "Status"], table: "collections" },
  drops: { title: "New Drops", columns: ["Name", "Status", "Opens"], table: "drops" },
  products: { title: "Products", columns: ["Name", "Slug", "Price (MMK)", "Stock", "Visibility"], table: "products" },
  inventory: { title: "Inventory", columns: ["Product", "Variant", "Stock", "Visibility"], table: "product_variants" },
  customers: { title: "Customers", columns: ["Name", "Email", "Verified at"], table: "users" },
  payments: { title: "Payments", columns: ["Order", "Method", "Amount (MMK)", "Status"], table: "payments" },
  admins: { title: "Admins", columns: ["Email", "Role"], table: "admins" },
  users: { title: "Users", columns: ["Name", "Email", "Created"], table: "users" },
  transfers: { title: "Ownership transfers", columns: ["Serial", "Sender", "Recipient", "Status", "Requested"], table: "ownership_transfers" },
} as const;

export type AdminSection = keyof typeof adminSections;

export async function getAdminSectionRecords(db: AdminDatabase, section: AdminSection) {
  const [table] = await db`
    SELECT 1 FROM sqlite_master WHERE name = ${adminSections[section].table} AND type = 'table'
  `;
  if (!table) return null;

  if (section === "inventory") {
    const columns = await db`PRAGMA table_info(product_variants)`;
    if (!columns.some((column) => column.name === "is_active")) return null;
  }

  // Queries project only fields displayed by the authorized operations view.
  switch (section) {
    case "categories": return db`SELECT id, name, slug, CASE is_active WHEN 1 THEN 'Active' ELSE 'Hidden' END AS visibility, is_active FROM categories ORDER BY sort_order, name LIMIT 100`;
    case "collections": return db`SELECT id, name, slug, status, description FROM collections WHERE deleted_at IS NULL ORDER BY name LIMIT 100`;
    case "drops": return db`SELECT id, name, status, opens_at, slug, description FROM drops WHERE deleted_at IS NULL ORDER BY opens_at DESC LIMIT 100`;
    case "products": return db`SELECT id, name, slug, price, stock, CASE is_active WHEN 1 THEN 'Visible' ELSE 'Hidden' END AS visibility, description, is_active FROM products ORDER BY created_at DESC LIMIT 100`;
    case "inventory": return db`
      SELECT variant.id, product.name, trim(COALESCE(variant.color_name, '') || ' ' || COALESCE(variant.size, '')) AS variant,
             variant.stock, CASE variant.is_active WHEN 1 THEN 'Visible' ELSE 'Hidden' END AS visibility,
             variant.is_active, variant.product_id, variant.size, variant.color_name, variant.price
      FROM product_variants variant JOIN products product ON product.id = variant.product_id
      ORDER BY product.name, variant.size LIMIT 100
    `;
    case "customers": return db`SELECT id, name, email, email_verified_at FROM users WHERE EXISTS (SELECT 1 FROM orders WHERE orders.user_id = users.id) ORDER BY created_at DESC LIMIT 100`;
    case "payments": return db`
      SELECT orders.id, orders.order_number, payment.method, payment.amount, payment.status
      FROM payments payment JOIN orders ON orders.id = payment.order_id
      ORDER BY payment.created_at DESC LIMIT 100
    `;
    case "admins": return db`
      SELECT admins.id, users.email, admins.role FROM admins JOIN users ON users.id = admins.user_id
      ORDER BY users.email LIMIT 100
    `;
    case "users": return db`SELECT id, name, email, created_at FROM users ORDER BY created_at DESC LIMIT 100`;
    case "transfers": return db`
      SELECT transfer.id, item.serial_number, sender.email AS sender_email,
             recipient.email AS recipient_email, transfer.status, transfer.created_at
      FROM ownership_transfers transfer
      JOIN product_items item ON item.id = transfer.product_item_id
      JOIN users sender ON sender.id = transfer.from_user_id
      JOIN users recipient ON recipient.id = transfer.recipient_user_id
      ORDER BY transfer.created_at DESC, transfer.id DESC LIMIT 100
    `;
  }
}

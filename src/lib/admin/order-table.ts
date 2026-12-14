import "server-only";
import { z } from "zod";

type OrderTableDatabase = (strings: TemplateStringsArray, ...values: unknown[]) =>
  Record<string, unknown>[] | Promise<Record<string, unknown>[]>;

export const adminOrderSorts = {
  created_at: "Created",
  order_number: "Order",
  customer_name: "Customer",
  status: "Order status",
  payment_status: "Payment",
  total_amount: "Total",
} as const;
export type AdminOrderSort = keyof typeof adminOrderSorts;
export const adminOrderStatuses = ["pending", "paid", "processing", "shipped", "delivered", "cancelled"] as const;
export const adminPaymentStatuses = ["pending", "approved", "rejected", "expired"] as const;

const querySchema = z.object({
  q: z.string().trim().max(100).catch(""),
  status: z.enum(["all", ...adminOrderStatuses]).catch("all"),
  payment: z.enum(["all", ...adminPaymentStatuses]).catch("all"),
  sort: z.enum(["created_at", "order_number", "customer_name", "status", "payment_status", "total_amount"]).catch("created_at"),
  direction: z.enum(["asc", "desc"]).catch("desc"),
  page: z.coerce.number().int().min(1).max(100000).catch(1),
});
export type AdminOrderQuery = z.output<typeof querySchema>;
export type AdminOrderRow = {
  id: string;
  order_number: string;
  customer_name: string;
  customer_email: string;
  status: string;
  payment_status: string;
  total_amount: number;
  created_at: string;
  courier: string | null;
  tracking_number: string | null;
  has_challan: 0 | 1;
};

export async function getAdminOrderPage(
  db: OrderTableDatabase,
  input: unknown,
  challansAvailable: boolean,
) {
  const query = querySchema.parse(input);
  const pageSize = 25;
  const pattern = `%${query.q.replace(/[\\%_]/g, "\\$&")}%`;
  const where = [
    `(order_number LIKE ? ESCAPE '\\' OR customer_name LIKE ? ESCAPE '\\' OR customer_email LIKE ? ESCAPE '\\' OR COALESCE(tracking_number,'') LIKE ? ESCAPE '\\')`,
  ];
  const bindings: unknown[] = [pattern, pattern, pattern, pattern];
  if (query.status !== "all") { where.push("status = ?"); bindings.push(query.status); }
  if (query.payment !== "all") { where.push("payment_status = ?"); bindings.push(query.payment); }
  const predicate = where.length ? `WHERE ${where.join(" AND ")}` : "";
  const run = (sql: string, params: unknown[]) => {
    const parts = sql.split("?");
    return db(Object.assign(parts, { raw: [...parts] }) as unknown as TemplateStringsArray, ...params);
  };
  const [row] = await run(`SELECT count(*) AS total FROM orders ${predicate}`, bindings);
  const total = Number(row?.total ?? 0);
  const page = Math.min(query.page, Math.max(1, Math.ceil(total / pageSize)));
  const sort = query.sort satisfies AdminOrderSort;
  const direction = query.direction === "asc" ? "ASC" : "DESC";
  const challan = challansAvailable
    ? "EXISTS (SELECT 1 FROM order_delivery_documents AS d WHERE d.order_id = orders.id AND d.status = 'active')"
    : "0";
  const records = await run(
    `SELECT id, order_number, customer_name, customer_email, status, payment_status, total_amount, created_at,
            courier, tracking_number, ${challan} AS has_challan
      FROM orders ${predicate}
      ORDER BY ${sort} ${direction}, id DESC LIMIT ? OFFSET ?`,
    [...bindings, pageSize, (page - 1) * pageSize],
  ) as AdminOrderRow[];
  return { records, query, page, pageSize, total };
}

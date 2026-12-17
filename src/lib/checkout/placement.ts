import { z } from "zod";
import type { DatabaseBatchStatement } from "@/lib/db/d1/client";
import { allowsCashOnDelivery, deliveryCities, deliveryCityLabels } from "./delivery-cities";
import { COD_DEPOSIT, formatMmkReference } from "./reference";

type CheckoutRow = Record<string, unknown>;

export type CheckoutDatabase = {
  (strings: TemplateStringsArray, ...values: unknown[]): CheckoutRow[] | Promise<CheckoutRow[]>;
  batch(statements: DatabaseBatchStatement[]): Promise<number[]>;
};

export type CheckoutConfiguration = {
  beforeReservation?: () => Promise<void>;
  deliveryOptions: { id: string; label: string; fee: number }[];
};

export const checkoutInput = z.strictObject({
  requestId: z.uuid(),
  name: z.string().trim().min(1).max(100),
  phone: z.string().trim().min(5).max(40).regex(/^\+?[\p{Nd} ()-]+$/u)
    .refine((phone) => (phone.match(/\p{Nd}/gu)?.length ?? 0) >= 5),
  address: z.string().trim().min(5).max(500),
  city: z.enum(deliveryCities),
  township: z.string().trim().min(1).max(100),
  locality: z.string().trim().max(100).optional(),
  deliveryOption: z.string().min(1).max(40),
  method: z.enum(["mmqr", "cod"]),
  lines: z.array(z.strictObject({
    productId: z.string().min(1).max(255),
    variantId: z.string().min(1).max(255).nullable(),
    quantity: z.number().int().min(1).max(20),
  })).min(1).max(20).refine((lines) => lines.reduce((sum, line) => sum + line.quantity, 0) <= 20),
}).refine((input) => input.city !== "other" || Boolean(input.locality));

export class CheckoutError extends Error {}
export class CheckoutUnavailable extends CheckoutError {}

export async function getCheckoutPaymentUsingDatabase(
  orderId: string,
  userId: string,
  db: CheckoutDatabase,
) {
  const [order] = await db`
    SELECT o.id, o.order_number, o.total_amount, o.status, o.payment_status, checkout.delivery_fee, p.amount, p.method,
           checkout.payment_note, checkout.balance_due, checkout.delivery_city, proof.submitted_at AS proof_submitted_at, proof.revision AS proof_revision, proof.replacement_reason
    FROM orders o JOIN checkout_orders checkout ON checkout.order_id = o.id
    JOIN payments p ON p.order_id = o.id
    LEFT JOIN checkout_payment_proofs proof ON proof.order_id = o.id
    WHERE o.id = ${orderId} AND o.user_id = ${userId}
  `;
  return order ?? null;
}

export async function placeCheckoutUsingDatabase(
  input: z.infer<typeof checkoutInput>,
  user: { id: string; email: string },
  db: CheckoutDatabase,
  config: CheckoutConfiguration | null,
) {
  // Recover committed orders before checking services needed only for new reservations.
  const existing = await getCheckoutPaymentUsingDatabase(input.requestId, user.id, db);
  if (existing) return existing;
  if (!config) throw new CheckoutUnavailable("Checkout is temporarily unavailable.");
  const delivery = config.deliveryOptions.find((option) => option.id === input.deliveryOption);
  if (!delivery) throw new CheckoutError("The selected delivery option is unavailable.");
  if (input.method === "cod" && !allowsCashOnDelivery(input.city)) {
    throw new CheckoutError("Cash on delivery is only available in Yangon and Mandalay.");
  }
  const locality = input.city === "other" ? input.locality : deliveryCityLabels[input.city];
  if (!locality) throw new CheckoutError("Enter the delivery city or town.");
  const deliveryAddress = [input.address, input.township, locality].join(", ");

  const priced = await Promise.all(input.lines.map(async (line) => {
    const [row] = await db`
      SELECT COALESCE(v.price, p.price) AS price
      FROM products p LEFT JOIN product_variants v
        ON v.product_id = p.id AND v.id = ${line.variantId} AND v.is_active = 1
      WHERE p.id = ${line.productId} AND p.is_active = 1
        AND ((${line.variantId} IS NULL AND NOT EXISTS (SELECT 1 FROM product_variants WHERE product_id=p.id))
             OR v.id IS NOT NULL)
    `;
    if (!row) throw new CheckoutError("A selected product or variant is unavailable.");
    return { ...line, price: Number(row.price) };
  }));
  const merchandiseTotal = priced.reduce((sum, line) => sum + line.quantity * line.price, 0);
  if (merchandiseTotal <= 0) throw new CheckoutError("This order has no payable total.");
  if (input.method === "cod" && merchandiseTotal < COD_DEPOSIT) {
    throw new CheckoutError("Cash on delivery requires an order total of at least 10,000 MMK.");
  }
  await config.beforeReservation?.();
  const amount = input.method === "cod" ? COD_DEPOSIT : merchandiseTotal;
  const id = input.requestId;
  const items: DatabaseBatchStatement[] = priced.flatMap((line) =>
    Array.from({ length: line.quantity }, () => ({
      query: `
        INSERT INTO order_items (id,order_id,product_id,variant_id,product_item_id,quantity,unit_price)
        VALUES (?,?,?, ?,(
          SELECT item.id FROM product_items item JOIN nfc_tags tag ON tag.product_item_id=item.id
          WHERE item.product_id=? AND item.variant_id IS ? AND item.status='available'
            AND tag.chip_uid IS NOT NULL AND tag.provisioning_status IN ('provisioned','qa_passed')
          ORDER BY item.id LIMIT 1
        ),1,?)
      `,
      params: [crypto.randomUUID(), id, line.productId, line.variantId, line.productId, line.variantId, line.price],
    })),
  );

  for (let attempt = 0; attempt < 4; attempt++) {
    const orderNumber = formatMmkReference(merchandiseTotal);
    const paymentReference = input.method === "cod" ? formatMmkReference(amount) : orderNumber;
    try {
      await db.batch([
        { query: "INSERT INTO orders (id,order_number,user_id,customer_name,customer_email,customer_phone,total_amount) VALUES (?,?,?,?,?,?,?)",
          params: [id, orderNumber, user.id, input.name, user.email, input.phone, merchandiseTotal] },
        { query: "INSERT INTO checkout_orders (order_id,delivery_address,delivery_option,delivery_fee,payment_reference,payment_note,balance_due,delivery_city) VALUES (?,?,?,?,?,?,?,?)",
          params: [id, deliveryAddress, delivery.label, delivery.fee, paymentReference, paymentReference, merchandiseTotal - amount, input.city] },
        ...items,
        { query: "INSERT INTO payments (id,order_id,method,amount) VALUES (?,?,?,?)", params: [crypto.randomUUID(), id, input.method, amount] },
      ]);
      return await getCheckoutPaymentUsingDatabase(id, user.id, db);
    } catch (error) {
      const prior = await getCheckoutPaymentUsingDatabase(id, user.id, db);
      if (prior) return prior;
      if (error instanceof Error && /checkout_(?:stock_or_price_changed|tagged_stock_unavailable)/.test(error.message)) {
        throw new CheckoutError("Stock or pricing changed. Refresh your cart and try again.");
      }
      if (!(error instanceof Error && /(?:orders\.order_number|checkout_orders\.payment_reference)/.test(error.message))) throw error;
    }
  }
  throw new CheckoutError("Another order used that reference. Please try again.");
}

import { z } from "zod";
import type { DatabaseBatchStatement } from "@/lib/db/d1/client";

const serialSchema = z.string().trim()
  .regex(/^[A-Za-z0-9][A-Za-z0-9_-]{0,63}$/)
  .transform((serial) => serial.toUpperCase());

export const garmentRegistrationSchema = z.strictObject({
  productId: z.string().trim().min(1).max(255),
  variantId: z.string().trim().min(1).max(255).nullable(),
  serials: z.array(serialSchema).min(1).max(25)
    .refine((serials) => new Set(serials).size === serials.length, "Enter each serial once."),
});

export type GarmentRegistration = z.output<typeof garmentRegistrationSchema>;
export type RegisteredGarment = { id: string; publicId: string; serial: string };

type RegistrationDb = {
  batch(statements: DatabaseBatchStatement[]): Promise<number[]>;
};

export class GarmentRegistrationConflict extends Error {}

export async function registerPhysicalGarments(
  db: RegistrationDb,
  actorId: string,
  input: GarmentRegistration,
): Promise<RegisteredGarment[]> {
  const registrations = input.serials.map((serial) => ({
    id: crypto.randomUUID(),
    publicId: crypto.randomUUID(),
    serial,
  }));

  try {
    await db.batch(registrations.flatMap(({ id, publicId, serial }) => [
      {
        // Invalid choices and case-insensitive collisions deliberately violate a
        // required column, aborting this entire batch, including audit rows.
        query: `INSERT INTO product_items (id, public_id, product_id, variant_id, serial_number, status)
          VALUES (?, ?, (
            SELECT p.id FROM products p
            WHERE p.id = ? AND p.catalog_removed_at IS NULL
              AND (
                (? IS NOT NULL AND EXISTS (
                  SELECT 1 FROM product_variants v WHERE v.id = ? AND v.product_id = p.id AND v.is_active = 1
                )) OR (? IS NULL AND NOT EXISTS (
                  SELECT 1 FROM product_variants v WHERE v.product_id = p.id AND v.is_active = 1
                ))
              )
          ), ?, (
            SELECT ? WHERE NOT EXISTS (SELECT 1 FROM product_items WHERE upper(serial_number) = ?)
          ), 'manufacturing')`,
        params: [id, publicId, input.productId, input.variantId, input.variantId, input.variantId, input.variantId, serial, serial],
      },
      {
        query: `INSERT INTO admin_activity_log (id, admin_user_id, action, entity_type, entity_id, summary)
          VALUES (?, ?, 'created', 'product_item', ?, ?)`,
        params: [crypto.randomUUID(), actorId, id, `Registered physical garment ${serial} for NFC preparation.`],
      },
    ]));
  } catch (error) {
    const detail = error instanceof Error ? error.message : "";
    if (/product_items\.serial_number/i.test(detail)) {
      throw new GarmentRegistrationConflict("A serial already exists. No garments were registered.");
    }
    if (/product_items\.product_id/i.test(detail)) {
      throw new GarmentRegistrationConflict("This product or variant is no longer available. Reload to check the current choices.");
    }
    throw error;
  }
  return registrations;
}

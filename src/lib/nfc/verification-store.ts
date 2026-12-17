import "server-only";
import type { NfcVerificationTarget, TapReservation } from "./types";

type Query = (sql: TemplateStringsArray, ...values: unknown[]) =>
  Record<string, unknown>[] | Promise<Record<string, unknown>[]>;

// Keep binding details server-side. Do not log the target or return it to a phone.
export async function findScanTarget(db: Query, publicId: string): Promise<NfcVerificationTarget | null> {
  const [row] = await db`
    SELECT pi.id AS product_item_id, pi.status AS item_status,
      nt.chip_uid, nt.tag_type, nt.key_version, nt.provisioning_status, nt.sdm_enabled
    FROM product_items pi
    LEFT JOIN nfc_tags nt ON nt.product_item_id = pi.id
    WHERE pi.public_id = ${publicId}
    LIMIT 1
  `;
  if (!row) return null;
  return {
    productItemId: String(row.product_item_id),
    itemStatus: String(row.item_status),
    chipUid: row.chip_uid == null ? null : String(row.chip_uid),
    tagType: row.tag_type == null ? null : String(row.tag_type),
    keyVersion: row.key_version == null ? null : Number(row.key_version),
    provisioningStatus: row.provisioning_status == null ? null : String(row.provisioning_status),
    sdmEnabled: Number(row.sdm_enabled) === 1,
  };
}

export async function reserveTap(db: Query, input: TapReservation): Promise<boolean> {
  // One D1 write. Recheck the binding and lifecycle *after* asynchronous
  // verification, and reject any counter at or below the high-water mark.
  const rows = await db`
    INSERT INTO nfc_verification_events (id, product_item_id, key_version, tap_counter)
    SELECT ${crypto.randomUUID()}, pi.id, nt.key_version, ${input.tapCounter}
    FROM product_items pi
    JOIN nfc_tags nt ON nt.product_item_id = pi.id
    WHERE pi.id = ${input.productItemId}
      AND pi.public_id = ${input.publicId}
      AND pi.status NOT IN ('manufacturing', 'retired')
      AND nt.chip_uid = ${input.chipUid}
      AND nt.tag_type = 'NTAG424DNA'
      AND nt.key_version = ${input.keyVersion}
      AND nt.sdm_enabled = 1
      AND nt.provisioning_status IN ('provisioned', 'qa_passed')
      AND NOT EXISTS (
        SELECT 1 FROM nfc_verification_events e
        WHERE e.product_item_id = pi.id AND e.key_version = nt.key_version
          AND e.tap_counter >= ${input.tapCounter}
      )
    ON CONFLICT(product_item_id, key_version, tap_counter) DO NOTHING
    RETURNING id
  `;
  return rows.length === 1;
}

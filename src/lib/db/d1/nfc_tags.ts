import "server-only";
import { getDatabase } from "./client";

type NfcTag = {
  id: string;
  product_item_id: string;
  chip_uid?: string | null;
  tag_type: string;
  key_version: number;
  provisioning_status: string;
  sdm_enabled: boolean;
  last_verified_at?: string | null;
  created_at: string;
  updated_at: string;
};

/**
 * Get NFC tag by product item ID
 */
export async function getNfcTagByItem(productId: string, serialNumber: string): Promise<NfcTag | null> {
  const db = getDatabase();
  
  const [productItem] = await db`SELECT id FROM product_items WHERE product_id = ${productId} AND serial_number = ${serialNumber} LIMIT 1`;
  
  if (!productItem) return null;
  
  const rows = await db`SELECT * FROM nfc_tags WHERE product_item_id = ${productItem.id}`;
  
  return rows[0] || null;
}

/**
 * Get all NFC tags for products (admin view)
 */
export async function getAllNfcTags(): Promise<NfcTag[]> {
  const db = getDatabase();
  
  const rows = await db`SELECT * FROM nfc_tags`;
  
  return rows.map(row => ({
    ...row,
    sdm_enabled: row.sdm_enabled === 1 ? true : false,
  }));
}

/**
 * Create an NFC tag record (factory provisioning)
 */
export async function createNfcTag({
  productItemId,
  chipUid,
  tagType = "NTAG424DNA",
  keyVersion = 1,
}: {
  productItemId: string;
  chipUid: string;
  tagType?: string;
  keyVersion?: number;
}): Promise<{ id: string }> {
  const db = getDatabase();
  
  const [result] = await db`
    INSERT INTO nfc_tags (id, product_item_id, chip_uid, tag_type, key_version, provisioning_status)
    VALUES (${crypto.randomUUID()}, ${productItemId}, ${chipUid}, ${tagType}, ${keyVersion}, 'testing')
    RETURNING id
  `;
  
  return result;
}

/**
 * Verify NFC tag exists and is associated with the correct item
 */
export async function verifyNfcTagAssociation({
  productItemId,
  chipUid,
}: {
  productItemId: string;
  chipUid: string;
}): Promise<boolean> {
  const db = getDatabase();
  
  const [result] = await db`SELECT 1 FROM nfc_tags WHERE product_item_id = ${productItemId} AND chip_uid = ${chipUid} AND length(trim(chip_uid)) > 0 LIMIT 1`;
  
  return !!result;
}

/**
 * Verify NFC tag UID for a specific product item
 */
export async function verifyNfcTagForItem({
  productId,
  serialNumber,
}: {
  productId: string;
  serialNumber: string;
}): Promise<{ chip_uid?: string; provisioning_status?: string } | null> {
  const db = getDatabase();
  
  const [productItem] = await db`SELECT id FROM product_items WHERE product_id = ${productId} AND serial_number = ${serialNumber} LIMIT 1`;
  
  if (!productItem) return null;
  
  const [result] = await db`SELECT chip_uid, provisioning_status FROM nfc_tags WHERE product_item_id = ${productItem.id} LIMIT 1`;
  
  return result || null;
}

/**
 * Get NFC tag details for a specific item
 */
export async function getNfcTagDetails({
  productId,
  serialNumber,
}: {
  productId: string;
  serialNumber: string;
}): Promise<NfcTag | null> {
  const db = getDatabase();
  
  const [productItem] = await db`SELECT id FROM product_items WHERE product_id = ${productId} AND serial_number = ${serialNumber} LIMIT 1`;
  
  if (!productItem) return null;
  
  const rows = await db`SELECT * FROM nfc_tags WHERE product_item_id = ${productItem.id}`;
  
  if (!rows[0]) return null;
  
  return { ...rows[0], sdm_enabled: rows[0].sdm_enabled === 1 ? true : false };
}

/**
 * Deactivate NFC tag (retired)
 */
export async function retireNfcTag({
  productId,
  serialNumber,
}: {
  productId: string;
  serialNumber: string;
}): Promise<void> {
  const db = getDatabase();
  
  const [productItem] = await db`SELECT id FROM product_items WHERE product_id = ${productId} AND serial_number = ${serialNumber} LIMIT 1`;
  
  if (!productItem) return;
  
  await db`UPDATE nfc_tags SET provisioning_status = 'retired' WHERE product_item_id = ${productItem.id}`;
}

/**
 * Get all active NFC tags (not retired)
 */
export async function getActiveNfcTags(limit: number = 10): Promise<NfcTag[]> {
  const db = getDatabase();
  
  const rows = await db`
    SELECT n.* FROM nfc_tags n
    INNER JOIN product_items pi ON n.product_item_id = pi.id
    WHERE n.provisioning_status NOT IN ('retired', 'unassigned')
    LIMIT ${limit}
  `;
  
  return rows.map(row => ({ ...row, sdm_enabled: row.sdm_enabled === 1 ? true : false }));
}

/**
 * Get NFC tag type for a specific item
 */
export async function getNfcTagType({
  productId,
  serialNumber,
}: {
  productId: string;
  serialNumber: string;
}): Promise<string | null> {
  const db = getDatabase();
  
  const [productItem] = await db`SELECT id FROM product_items WHERE product_id = ${productId} AND serial_number = ${serialNumber} LIMIT 1`;
  
  if (!productItem) return null;
  
  const [nfcTag] = await db`SELECT tag_type FROM nfc_tags WHERE product_item_id = ${productItem.id} LIMIT 1`;
  
  return nfcTag?.tag_type || "NTAG424DNA";
}

/**
 * Get SDM enabled status for a specific item
 */
export async function getNfcSdmEnabled({
  productId,
  serialNumber,
}: {
  productId: string;
  serialNumber: string;
}): Promise<boolean> {
  const db = getDatabase();
  
  const [productItem] = await db`SELECT id FROM product_items WHERE product_id = ${productId} AND serial_number = ${serialNumber} LIMIT 1`;
  
  if (!productItem) return false;
  
  const [nfcTag] = await db`SELECT sdm_enabled FROM nfc_tags WHERE product_item_id = ${productItem.id} LIMIT 1`;
  
  return !!nfcTag?.sdm_enabled;
}
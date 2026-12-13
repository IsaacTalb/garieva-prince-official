import "server-only";
import { z } from "zod";
const schema = z.object({ productId: z.string().min(1).max(100), mediaId: z.number().int().positive(), alt: z.string().trim().min(1).max(500), position: z.number().int().min(0).max(999) });
type Database = { batch: (statements: { query: string; params: unknown[] }[]) => Promise<number[]> };
export async function updateProductMediaMetadata(db: Database, actorId: string, input: unknown) {
 const data = schema.parse(input);
 const [changed] = await db.batch([
  { query: "UPDATE product_media SET alt_text=?, position=? WHERE id=? AND product_id=?", params: [data.alt, data.position, data.mediaId, data.productId] },
  { query: "INSERT INTO audit_logs (id,actor_user_id,entity_type,entity_id,action,after_json) SELECT ?,?,'product_media',?,'media_metadata_updated',? WHERE changes()=1", params: [crypto.randomUUID(), actorId, String(data.mediaId), JSON.stringify(data)] },
 ]);
 return changed === 1;
}

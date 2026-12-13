import "server-only";
import { z } from "zod";
const inputSchema = z.object({ productId: z.string().min(1).max(100), stageId: z.uuid(), alt: z.string().trim().min(1).max(500), position: z.number().int().min(0).max(999), confirmPublic: z.literal(true) });
export type PublicationInput = z.infer<typeof inputSchema>;
export type PublicationDependencies = {
 authorize: () => Promise<{ id: string }>;
 stage: (productId: string, stageId: string) => Promise<{ key: string; state: string } | null>;
 published: (productId: string, publicKey: string) => Promise<boolean>;
 readPrivate: (key: string) => Promise<Uint8Array>;
 normalize: (bytes: Uint8Array) => Promise<Uint8Array>;
 putPublic: (key: string, bytes: Uint8Array) => Promise<void>;
 commit: (input: PublicationInput, key: string, actorId: string) => Promise<void>;
};
/** No route exposes this until a Workers-compatible decoder and recovery flow are wired. */
export async function publishProductImage(input: unknown, deps: PublicationDependencies) {
 const actor = await deps.authorize();
 const parsed = inputSchema.parse(input);
 const stage = await deps.stage(parsed.productId, parsed.stageId);
 if (!stage || stage.state !== "ready" || !stage.key.startsWith(`product-staging/${parsed.productId}/`)) throw new Error("Stage does not belong to this product or is not ready");
 const publicKey = `product/${parsed.productId}/${parsed.stageId}.webp`;
 if (await deps.published(parsed.productId, publicKey)) return { publicKey, alreadyPublished: true };
 const source = await deps.readPrivate(stage.key);
 if (!source.length || source.length > 5 * 1024 * 1024) throw new Error("Invalid staged image size");
 const normalized = await deps.normalize(source);
 if (!normalized.length || normalized.length > 5 * 1024 * 1024) throw new Error("Invalid normalized image size");
 // Deterministic key makes retry converge after a put succeeds but DB commit fails.
 // Keep private stage and public candidate for reconciliation; never delete an object another retry may use.
 await deps.putPublic(publicKey, normalized);
 await deps.commit(parsed, publicKey, actor.id);
 return { publicKey, alreadyPublished: false };
}

export async function commitPublishedMedia(db: { batch: (statements: { query: string; params: unknown[] }[]) => Promise<number[]> }, input: PublicationInput, key: string, actorId: string) {
 const [changed] = await db.batch([
  { query: `INSERT INTO product_media (product_id,object_key,alt_text,position)
    SELECT ?,?,?,? WHERE EXISTS (SELECT 1 FROM product_media_staging WHERE id=? AND product_id=? AND state='ready')
    ON CONFLICT(product_id,object_key) DO NOTHING`, params: [input.productId,key,input.alt,input.position,input.stageId,input.productId] },
  { query: "INSERT INTO audit_logs (id,actor_user_id,entity_type,entity_id,action,after_json) SELECT ?,?,'product',?,'media_published',? WHERE changes()=1", params: [crypto.randomUUID(),actorId,input.productId,JSON.stringify({ stageId: input.stageId, key })] },
 ]);
 if (changed !== 1) throw new Error("Publication unchanged; recheck staged ownership or retry idempotency lookup");
}

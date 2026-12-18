import "server-only";
import { browserFacingRequestOrigin, isCrossOriginWrite } from "@/lib/auth/request-origin";
import { z } from "zod";
export const MAX_STAGE_BYTES = 5 * 1024 * 1024;
const inputSchema = z.object({ productId: z.string().min(1).max(100).regex(/^[a-zA-Z0-9_-]+$/), contentType: z.enum(["image/jpeg", "image/png", "image/webp"]) });
export type StageDependencies = {
 authorize: () => Promise<{ id: string }>;
 reserve: (record: { id: string; productId: string; actorId: string; key: string; contentType: string; size: number }) => Promise<boolean>;
 put: (key: string, contentType: string, bytes: Uint8Array) => Promise<void>;
 mark: (id: string, state: "ready" | "failed") => Promise<void>;
};
export async function stageProductImage(request: Request, deps: StageDependencies) {
 const actor = await deps.authorize();
 const url = new URL(request.url);
 if (isCrossOriginWrite(request.method, request.headers, browserFacingRequestOrigin(request.url, request.headers))) return Response.json({ error: "Cross-origin request denied" }, { status: 403 });
 const parsed = inputSchema.safeParse({ productId: url.searchParams.get("productId"), contentType: request.headers.get("content-type") });
 if (!parsed.success || !request.body) return Response.json({ error: "Use a product ID and JPEG, PNG or WebP image" }, { status: 400 });
 const declared = Number(request.headers.get("content-length"));
 if (declared > MAX_STAGE_BYTES) return Response.json({ error: "Maximum image size is 5 MiB" }, { status: 413 });
 const reader = request.body.getReader(); const chunks: Uint8Array[] = []; let size = 0;
 while (true) { const { done, value } = await reader.read(); if (done) break; size += value.byteLength;
   if (size > MAX_STAGE_BYTES) { await reader.cancel(); return Response.json({ error: "Maximum image size is 5 MiB" }, { status: 413 }); }
   chunks.push(value);
 }
 const bytes = new Uint8Array(size); let offset = 0;
 for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.length; }
 const type = parsed.data.contentType;
 const signature = type === "image/png" ? [137,80,78,71,13,10,26,10].every((v,i) => bytes[i] === v)
  : type === "image/jpeg" ? bytes[0] === 255 && bytes[1] === 216 && bytes[2] === 255
  : String.fromCharCode(...bytes.slice(0,4)) === "RIFF" && String.fromCharCode(...bytes.slice(8,12)) === "WEBP";
 if (!signature || size < 12) return Response.json({ error: "Invalid image signature" }, { status: 400 });
 const id = crypto.randomUUID();
 const key = `product-staging/${parsed.data.productId}/${id}`;
 if (!await deps.reserve({ id, key, productId: parsed.data.productId, actorId: actor.id, contentType: type, size })) return Response.json({ error: "Product unavailable or staging quota reached" }, { status: 409 });
 try { await deps.put(key, type, bytes); await deps.mark(id, "ready"); }
 catch { await deps.mark(id, "failed").catch(() => undefined); return Response.json({ error: "Upload incomplete; retained staging record requires reconciliation" }, { status: 503 }); }
 return Response.json({ id, state: "private-staged", published: false }, { status: 201, headers: { "Cache-Control": "private, no-store" } });
}

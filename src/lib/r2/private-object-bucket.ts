import "server-only";
import { DeleteObjectCommand, GetObjectCommand, PutObjectCommand } from "@aws-sdk/client-s3";
import { getCloudflareContext } from "@opennextjs/cloudflare";
import { getPrivateR2BucketName, getR2 } from "./client";

type NativeBucket = {
  get(key: string): Promise<{ body: ReadableStream<Uint8Array>; size: number; httpMetadata?: { contentType?: string } } | null>;
  put(key: string, bytes: Uint8Array, options: { httpMetadata: { contentType: string; cacheControl: string } }): Promise<unknown>;
  delete(key: string): Promise<void>;
};

export function privateObjectBucket() {
  // Never fall back to storefront storage. The native binding is explicitly
  // configured to the existing private bucket in the production Worker.
  let native: NativeBucket | undefined;
  try {
    native = (getCloudflareContext().env as unknown as { GP_PRIVATE_FILES?: NativeBucket }).GP_PRIVATE_FILES;
  } catch { /* Standalone development can still use its configured private S3 bucket. */ }
  const cacheControl = "private, no-store";
  if (native) return {
    async get(key: string) {
      const file = await native.get(key);
      return file && { body: file.body, length: file.size, mime: file.httpMetadata?.contentType };
    },
    async put(key: string, mime: string, bytes: Uint8Array) {
      await native.put(key, bytes, { httpMetadata: { contentType: mime, cacheControl } });
    },
    async remove(key: string) { await native.delete(key); },
  };
  const Bucket = getPrivateR2BucketName();
  const client = getR2();
  return {
    async get(Key: string) {
      const file = await client.send(new GetObjectCommand({ Bucket, Key }), { abortSignal: AbortSignal.timeout(5000) });
      return file.Body ? { body: file.Body.transformToWebStream(), length: file.ContentLength, mime: file.ContentType } : null;
    },
    async put(Key: string, ContentType: string, Body: Uint8Array) {
      await client.send(new PutObjectCommand({ Bucket, Key, ContentType, Body, ContentLength: Body.byteLength,
        CacheControl: cacheControl }), { abortSignal: AbortSignal.timeout(10000) });
    },
    async remove(Key: string) {
      await client.send(new DeleteObjectCommand({ Bucket, Key }), { abortSignal: AbortSignal.timeout(5000) });
    },
  };
}

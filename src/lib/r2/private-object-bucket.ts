import "server-only";
import { DeleteObjectCommand, GetObjectCommand, HeadObjectCommand, PutObjectCommand } from "@aws-sdk/client-s3";
import { getCloudflareContext } from "@opennextjs/cloudflare";
import { getPrivateR2BucketName, getR2 } from "./client";
import type { ByteRange } from "./product-media-bucket";

type NativeHead = { size: number; httpMetadata?: { contentType?: string } };

type NativeBucket = {
  head(key: string): Promise<NativeHead | null>;
  get(key: string, options?: { range: ByteRange }): Promise<(NativeHead & { body: ReadableStream<Uint8Array> }) | null>;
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
    async head(key: string) {
      const file = await native.head(key);
      return file && { length: file.size, mime: file.httpMetadata?.contentType };
    },
    async get(key: string, range?: ByteRange) {
      const file = await native.get(key, range ? { range } : undefined);
      return file && { body: file.body, length: range?.length ?? file.size, mime: file.httpMetadata?.contentType };
    },
    async put(key: string, mime: string, bytes: Uint8Array) {
      await native.put(key, bytes, { httpMetadata: { contentType: mime, cacheControl } });
    },
    async remove(key: string) { await native.delete(key); },
  };
  const Bucket = getPrivateR2BucketName();
  const client = getR2();
  return {
    async head(Key: string) {
      const file = await client.send(new HeadObjectCommand({ Bucket, Key }), { abortSignal: AbortSignal.timeout(5000) });
      return { length: file.ContentLength, mime: file.ContentType };
    },
    async get(Key: string, range?: ByteRange) {
      const file = await client.send(new GetObjectCommand({ Bucket, Key,
        Range: range ? `bytes=${range.offset}-${range.offset + range.length - 1}` : undefined,
      }), { abortSignal: AbortSignal.timeout(5000) });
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

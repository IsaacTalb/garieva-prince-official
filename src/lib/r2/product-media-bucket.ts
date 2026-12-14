import "server-only";
import { GetObjectCommand, HeadObjectCommand, ListObjectsV2Command, PutObjectCommand } from "@aws-sdk/client-s3";
import { getCloudflareContext } from "@opennextjs/cloudflare";
import { getR2, getR2Configuration } from "./client";

type Head = { size: number; httpMetadata?: { contentType?: string } };
type NativeBucket = {
  head(key: string): Promise<Head | null>;
  put(key: string, bytes: Uint8Array, options: { httpMetadata: { contentType: string; cacheControl: string } }): Promise<Head>;
  get(key: string, options?: { range: { offset: number; length: number } }): Promise<(Head & { body: ReadableStream<Uint8Array> }) | null>;
  list(options: { prefix: string; limit: number }): Promise<{ objects: (Head & { key: string })[]; truncated: boolean }>;
};
export type ByteRange = { offset: number; length: number };

export function hasNativeProductMediaBucket() {
  return Boolean(nativeProductMediaBucket());
}

function nativeProductMediaBucket() {
  try {
    if (process.env.R2_PRIVATE_BUCKET_NAME === "garievaprinceofficial") {
      throw new Error("Storefront and private media buckets must be separate");
    }
    return (getCloudflareContext().env as unknown as { PRODUCT_MEDIA_PUBLIC?: NativeBucket }).PRODUCT_MEDIA_PUBLIC;
  } catch { return undefined; }
}

function publicS3() {
  return { client: getR2(), bucket: getR2Configuration().R2_PUBLIC_BUCKET_NAME };
}

export async function headPublicProductFile(key: string) {
  const native = nativeProductMediaBucket();
  if (native) {
    const object = await native.head(key);
    return object && { size: object.size, mime: object.httpMetadata?.contentType };
  }
  const { client, bucket } = publicS3();
  try {
    const object = await client.send(new HeadObjectCommand({ Bucket: bucket, Key: key }));
    return { size: object.ContentLength, mime: object.ContentType };
  } catch (error) { if (isMissing(error)) return null; throw error; }
}

export async function putPublicProductFile(key: string, bytes: Uint8Array, mime: string) {
  const native = nativeProductMediaBucket();
  const cacheControl = "public, max-age=31536000, immutable";
  if (native) await native.put(key, bytes, { httpMetadata: { contentType: mime, cacheControl } });
  else {
    const { client, bucket } = publicS3();
    await client.send(new PutObjectCommand({ Bucket: bucket, Key: key, Body: bytes, ContentType: mime,
      CacheControl: cacheControl, ContentLength: bytes.byteLength }));
  }
  const stored = await headPublicProductFile(key);
  if (stored?.size !== bytes.byteLength || stored.mime !== mime) throw new Error("Could not verify stored media");
}

export async function getPublicProductFile(key: string, range?: ByteRange) {
  const native = nativeProductMediaBucket();
  if (native) {
    const object = await native.get(key, range ? { range } : undefined);
    return object && { body: object.body, length: range?.length ?? object.size, mime: object.httpMetadata?.contentType };
  }
  const { client, bucket } = publicS3();
  try {
    const object = await client.send(new GetObjectCommand({ Bucket: bucket, Key: key,
      Range: range ? `bytes=${range.offset}-${range.offset + range.length - 1}` : undefined,
    }));
    return { body: object.Body?.transformToWebStream(), length: object.ContentLength, mime: object.ContentType };
  } catch (error) { if (isMissing(error)) return null; throw error; }
}

export async function listPublicProductFiles(prefix: string) {
  const native = nativeProductMediaBucket();
  if (native) {
    const page = await native.list({ prefix, limit: 40 });
    return { files: page.objects.map(({ key, size }) => ({ key, size })), truncated: page.truncated };
  }
  const { client, bucket } = publicS3();
  const page = await client.send(new ListObjectsV2Command({ Bucket: bucket, Prefix: prefix, MaxKeys: 40 }));
  return { files: (page.Contents ?? []).map(({ Key: key, Size: size }) => ({ key, size })), truncated: Boolean(page.IsTruncated) };
}

function isMissing(error: unknown) {
  return error instanceof Error && ["NoSuchKey", "NotFound"].includes(error.name);
}

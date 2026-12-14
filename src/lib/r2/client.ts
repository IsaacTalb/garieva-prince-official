import "server-only";
import { S3Client } from "@aws-sdk/client-s3";
import { ConfigurationError, r2ConfigSchema, r2CredentialsSchema, readConfiguration } from "@/lib/config";

let client: S3Client | undefined;

export function getR2Configuration() {
  return readConfiguration(r2ConfigSchema, "Media storage");
}

export function getR2() {
  if (!client) {
    const env = readConfiguration(r2CredentialsSchema, "Media storage credentials");
    client = new S3Client({
      region: "auto",
      endpoint: `https://${env.R2_ACCOUNT_ID}.r2.cloudflarestorage.com`,
      credentials: { accessKeyId: env.R2_ACCESS_KEY_ID, secretAccessKey: env.R2_SECRET_ACCESS_KEY },
    });
  }
  return client;
}


// A private draft does not need a public CDN hostname. Never select the public bucket as a fallback.
export function getPrivateR2BucketName() {
  const name = process.env.R2_PRIVATE_BUCKET_NAME?.trim();
  if (!name || name === process.env.R2_PUBLIC_BUCKET_NAME?.trim() || name === "garievaprinceofficial") {
    throw new ConfigurationError("Private media storage");
  }
  return name;
}

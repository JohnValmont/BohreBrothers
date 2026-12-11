import "server-only";
import { S3Client } from "@aws-sdk/client-s3";
import { env } from "./env";

/**
 * S3-compatible object storage (Supabase Storage, AWS S3, Cloudflare R2, MinIO). Configured when S3_BUCKET is set.
 * Uploaded files live under S3_PREFIX (default "uploads/"), database backups under "backups/".
 */
let client: S3Client | null = null;
export function s3(): { client: S3Client; bucket: string; prefix: string } | null {
  const e = env();
  if (!e.S3_BUCKET) return null;
  client ??= new S3Client({
    region: e.S3_REGION,
    endpoint: e.S3_ENDPOINT,
    forcePathStyle: e.S3_FORCE_PATH_STYLE,
    credentials: e.S3_ACCESS_KEY_ID && e.S3_SECRET_ACCESS_KEY ? { accessKeyId: e.S3_ACCESS_KEY_ID, secretAccessKey: e.S3_SECRET_ACCESS_KEY } : undefined,
  });
  return { client, bucket: e.S3_BUCKET, prefix: e.S3_PREFIX };
}

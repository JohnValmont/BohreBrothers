import "server-only";
import type { S3Client } from "@aws-sdk/client-s3";
import { env } from "./env";

type Sdk = typeof import("@aws-sdk/client-s3");
export type S3Conn = { client: S3Client; sdk: Sdk };

/**
 * S3-compatible object storage (Supabase Storage, AWS S3, Cloudflare R2, MinIO). Configured when S3_BUCKET is set.
 * Uploaded files live under S3_PREFIX (default "uploads/"), database backups under "backups/".
 *
 * The AWS SDK is large, so it is loaded on first use (an upload, a download, a backup), not when a page that merely
 * links to those features starts. That keeps it out of the cold start of every other admin page.
 */
let conn: Promise<S3Conn> | null = null;
export function s3(): { bucket: string; prefix: string; connect: () => Promise<S3Conn> } | null {
  const e = env();
  if (!e.S3_BUCKET) return null;
  const connect = () =>
    (conn ??= import("@aws-sdk/client-s3").then(
      (sdk) => ({
        sdk,
        client: new sdk.S3Client({
          region: e.S3_REGION,
          endpoint: e.S3_ENDPOINT,
          forcePathStyle: e.S3_FORCE_PATH_STYLE,
          credentials: e.S3_ACCESS_KEY_ID && e.S3_SECRET_ACCESS_KEY ? { accessKeyId: e.S3_ACCESS_KEY_ID, secretAccessKey: e.S3_SECRET_ACCESS_KEY } : undefined,
        }),
      }),
      (err) => { conn = null; throw err; },
    ));
  return { bucket: e.S3_BUCKET, prefix: e.S3_PREFIX, connect };
}

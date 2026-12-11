import "server-only";
import { mkdir, readFile, writeFile, unlink } from "node:fs/promises";
import path from "node:path";
import { s3 } from "./s3";
import { decryptBuffer, encryptBuffer, randomToken, sha256 } from "./crypto";
import { env } from "./env";

export const ALLOWED_MIME = ["image/jpeg", "image/png", "image/webp", "application/pdf"] as const;

export class UploadError extends Error {}

const root = () => path.resolve(env().STORAGE_DIR);
const KEY_RE = /^\d{4}\/\d{2}\/[\w-]+\.bin$/;

/**
 * Where encrypted bytes live. Local disk by default; any S3-compatible bucket (AWS S3, Cloudflare R2,
 * Backblaze B2, MinIO) when S3_BUCKET is set, which serverless hosts such as Vercel need because
 * their filesystem does not persist. Files are encrypted before they leave the app either way.
 */
type Backend = { put(key: string, data: Buffer): Promise<void>; get(key: string): Promise<Buffer>; del(key: string): Promise<void> };

function backend(): Backend {
  const o = s3();
  if (o) {
    const { bucket: Bucket, prefix } = o;
    return {
      async put(key, data) { const { client, sdk } = await o.connect(); await client.send(new sdk.PutObjectCommand({ Bucket, Key: prefix + key, Body: data, ContentType: "application/octet-stream" })); },
      async get(key) { const { client, sdk } = await o.connect(); const r = await client.send(new sdk.GetObjectCommand({ Bucket, Key: prefix + key })); return Buffer.from(await r.Body!.transformToByteArray()); },
      async del(key) { const { client, sdk } = await o.connect(); await client.send(new sdk.DeleteObjectCommand({ Bucket, Key: prefix + key })); },
    };
  }
  return {
    async put(key, data) { const full = path.join(root(), key); await mkdir(path.dirname(full), { recursive: true }); await writeFile(full, data, { mode: 0o600 }); },
    async get(key) { return readFile(path.join(root(), key)); },
    async del(key) { await unlink(path.join(root(), key)); },
  };
}

/**
 * Validates by magic bytes (never trusts the browser's Content-Type or the file name), caps size,
 * encrypts with AES-256-GCM and stores under a random key outside the web root.
 */
export async function storeUpload(file: File): Promise<{ storageKey: string; mime: string; size: number; sha256: string; fileName: string }> {
  const max = env().MAX_UPLOAD_MB * 1024 * 1024;
  if (file.size === 0) throw new UploadError("The file is empty.");
  if (file.size > max) throw new UploadError(`Files must be under ${env().MAX_UPLOAD_MB} MB.`);
  const buf = Buffer.from(await file.arrayBuffer());
  const { fileTypeFromBuffer } = await import("file-type");
  const type = await fileTypeFromBuffer(buf);
  if (!type || !(ALLOWED_MIME as readonly string[]).includes(type.mime)) {
    throw new UploadError("Only JPG, PNG, WebP images and PDF files are accepted.");
  }
  const now = new Date();
  const storageKey = `${now.getUTCFullYear()}/${String(now.getUTCMonth() + 1).padStart(2, "0")}/${randomToken(18)}.bin`;
  await backend().put(storageKey, encryptBuffer(buf));
  const safeName = file.name.replace(/[^\w.\- ]+/g, "_").slice(0, 120) || `upload.${type.ext}`;
  return { storageKey, mime: type.mime, size: buf.length, sha256: sha256(buf), fileName: safeName };
}

export async function readStored(storageKey: string): Promise<Buffer> {
  if (!KEY_RE.test(storageKey)) throw new Error("Bad storage key");
  return decryptBuffer(await backend().get(storageKey));
}

export async function deleteStored(storageKey: string) {
  if (!KEY_RE.test(storageKey)) return;
  await backend().del(storageKey).catch(() => {});
}

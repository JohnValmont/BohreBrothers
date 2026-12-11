import "server-only";
import { mkdir, readFile, writeFile, unlink } from "node:fs/promises";
import path from "node:path";
import { fileTypeFromBuffer } from "file-type";
import { decryptBuffer, encryptBuffer, randomToken, sha256 } from "./crypto";
import { env } from "./env";

export const ALLOWED_MIME = ["image/jpeg", "image/png", "image/webp", "application/pdf"] as const;

export class UploadError extends Error {}

const root = () => path.resolve(env().STORAGE_DIR);

/**
 * Validates by magic bytes (never trusts the browser's Content-Type or the file name), caps size,
 * encrypts with AES-256-GCM and stores under a random key outside the web root.
 */
export async function storeUpload(file: File): Promise<{ storageKey: string; mime: string; size: number; sha256: string; fileName: string }> {
  const max = env().MAX_UPLOAD_MB * 1024 * 1024;
  if (file.size === 0) throw new UploadError("The file is empty.");
  if (file.size > max) throw new UploadError(`Files must be under ${env().MAX_UPLOAD_MB} MB.`);
  const buf = Buffer.from(await file.arrayBuffer());
  const type = await fileTypeFromBuffer(buf);
  if (!type || !(ALLOWED_MIME as readonly string[]).includes(type.mime)) {
    throw new UploadError("Only JPG, PNG, WebP images and PDF files are accepted.");
  }
  const now = new Date();
  const storageKey = `${now.getUTCFullYear()}/${String(now.getUTCMonth() + 1).padStart(2, "0")}/${randomToken(18)}.bin`;
  const full = path.join(root(), storageKey);
  await mkdir(path.dirname(full), { recursive: true });
  await writeFile(full, encryptBuffer(buf), { mode: 0o600 });
  const safeName = file.name.replace(/[^\w.\- ]+/g, "_").slice(0, 120) || `upload.${type.ext}`;
  return { storageKey, mime: type.mime, size: buf.length, sha256: sha256(buf), fileName: safeName };
}

export async function readStored(storageKey: string): Promise<Buffer> {
  if (!/^\d{4}\/\d{2}\/[\w-]+\.bin$/.test(storageKey)) throw new Error("Bad storage key");
  return decryptBuffer(await readFile(path.join(root(), storageKey)));
}

export async function deleteStored(storageKey: string) {
  if (!/^\d{4}\/\d{2}\/[\w-]+\.bin$/.test(storageKey)) return;
  await unlink(path.join(root(), storageKey)).catch(() => {});
}

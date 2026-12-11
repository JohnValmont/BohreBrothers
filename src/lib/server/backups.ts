import "server-only";
import { spawn } from "node:child_process";
import { createReadStream } from "node:fs";
import { mkdir, readdir, readFile, stat, unlink } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { Readable } from "node:stream";
import { s3 } from "./s3";

export const BACKUP_NAME = /^(db|files)-\d{8}-\d{6}\.(dump|tar\.gz)$/;
const S3_PREFIX = "backups/";
const keepDays = () => Math.max(1, Number(process.env.BACKUP_KEEP_DAYS) || 14);

/**
 * Backups are on when BACKUP_DIR is set (kept on this machine's disk) or when object storage is configured
 * (dumped to a temporary folder, uploaded to the bucket under backups/, then removed locally).
 */
export const backupsEnabled = () => Boolean(process.env.BACKUP_DIR || s3());
const workDir = () => (process.env.BACKUP_DIR ? path.resolve(process.env.BACKUP_DIR) : path.join(os.tmpdir(), "bohre-backups"));

export type BackupItem = { name: string; size: number; at: Date };

export async function listBackups(): Promise<BackupItem[] | null> {
  if (!backupsEnabled()) return null;
  const o = s3();
  if (o) {
    const items: BackupItem[] = [];
    const { client, sdk } = await o.connect();
    let token: string | undefined;
    do {
      const r = await client.send(new sdk.ListObjectsV2Command({ Bucket: o.bucket, Prefix: S3_PREFIX, ContinuationToken: token }));
      for (const c of r.Contents ?? []) {
        const name = c.Key?.slice(S3_PREFIX.length) ?? "";
        if (BACKUP_NAME.test(name)) items.push({ name, size: c.Size ?? 0, at: c.LastModified ?? new Date(0) });
      }
      token = r.IsTruncated ? r.NextContinuationToken : undefined;
    } while (token);
    return items.sort((a, b) => +b.at - +a.at);
  }
  const dir = workDir();
  try {
    const names = (await readdir(dir)).filter((n) => BACKUP_NAME.test(n));
    const items = await Promise.all(names.map(async (name) => ({ name, ...(await stat(path.join(dir, name))) })));
    return items.map((i) => ({ name: i.name, size: i.size, at: i.mtime })).sort((a, b) => +b.at - +a.at);
  } catch {
    return [];
  }
}

/** A backup file as a web stream, or null. `name` must already match BACKUP_NAME. */
export async function openBackup(name: string): Promise<{ body: ReadableStream; size: number } | null> {
  if (!BACKUP_NAME.test(name) || !backupsEnabled()) return null;
  const o = s3();
  if (o) {
    try {
      const { client, sdk } = await o.connect();
      const r = await client.send(new sdk.GetObjectCommand({ Bucket: o.bucket, Key: S3_PREFIX + name }));
      if (!r.Body) return null;
      return { body: r.Body.transformToWebStream(), size: r.ContentLength ?? 0 };
    } catch {
      return null;
    }
  }
  const file = path.join(workDir(), name);
  const st = await stat(file).catch(() => null);
  if (!st?.isFile()) return null;
  return { body: Readable.toWeb(createReadStream(file)) as ReadableStream, size: st.size };
}

/** Runs scripts/backup.sh (fixed command, no user input reaches the shell). */
function runScript(dir: string): Promise<{ ok: boolean; output: string }> {
  return new Promise((resolve) => {
    let output = "";
    const p = spawn("bash", [path.join(process.cwd(), "scripts", "backup.sh")], {
      env: { ...process.env, BACKUP_DIR: dir, BACKUP_SKIP_FILES: s3() ? "1" : (process.env.BACKUP_SKIP_FILES ?? "") },
      timeout: 10 * 60_000,
    });
    p.stdout.on("data", (d) => (output += d));
    p.stderr.on("data", (d) => (output += d));
    p.on("error", (e) => resolve({ ok: false, output: e.message }));
    p.on("exit", (code) => resolve({ ok: code === 0, output: output.slice(-2000) }));
  });
}

/**
 * Takes a backup. With object storage: dump to a temp folder, upload, delete the local copy, and prune bucket
 * backups older than BACKUP_KEEP_DAYS. Uploaded files already live in the bucket, so only the database is dumped.
 */
export async function performBackup(): Promise<{ ok: boolean; output: string; uploaded: string[] }> {
  if (!backupsEnabled()) return { ok: false, output: "Backups are not configured: set BACKUP_DIR or S3_BUCKET.", uploaded: [] };
  const dir = workDir();
  await mkdir(dir, { recursive: true, mode: 0o700 });
  const r = await runScript(dir);
  const o = s3();
  if (!r.ok || !o) return { ...r, uploaded: [] };
  const uploaded: string[] = [];
  try {
    const { client, sdk } = await o.connect();
    for (const name of (await readdir(dir)).filter((n) => BACKUP_NAME.test(n))) {
      const file = path.join(dir, name);
      await client.send(new sdk.PutObjectCommand({ Bucket: o.bucket, Key: S3_PREFIX + name, Body: await readFile(file), ContentType: "application/octet-stream" }));
      await unlink(file);
      uploaded.push(name);
    }
    const cutoff = Date.now() - keepDays() * 86_400_000;
    const old = ((await listBackups()) ?? []).filter((b) => +b.at < cutoff);
    if (old.length) await client.send(new sdk.DeleteObjectsCommand({ Bucket: o.bucket, Delete: { Objects: old.map((b) => ({ Key: S3_PREFIX + b.name })) } }));
    return { ok: true, output: r.output + `\nuploaded ${uploaded.join(", ")}; pruned ${old.length}`, uploaded };
  } catch (e) {
    return { ok: false, output: r.output + `\nupload failed: ${(e as Error).message}`, uploaded };
  }
}

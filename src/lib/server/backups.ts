import "server-only";
import { spawn } from "node:child_process";
import { readdir, stat } from "node:fs/promises";
import path from "node:path";

export const BACKUP_NAME = /^(db|files)-\d{8}-\d{6}\.(dump|tar\.gz)$/;
export const backupDir = () => (process.env.BACKUP_DIR ? path.resolve(process.env.BACKUP_DIR) : null);

export async function listBackups() {
  const dir = backupDir();
  if (!dir) return null;
  try {
    const names = (await readdir(dir)).filter((n) => BACKUP_NAME.test(n));
    const items = await Promise.all(names.map(async (name) => ({ name, ...(await stat(path.join(dir, name))) })));
    return items.map((i) => ({ name: i.name, size: i.size, at: i.mtime })).sort((a, b) => +b.at - +a.at);
  } catch {
    return [];
  }
}

/** Runs scripts/backup.sh (fixed command, no user input reaches the shell). */
export function runBackupScript(): Promise<{ ok: boolean; output: string }> {
  return new Promise((resolve) => {
    let output = "";
    const p = spawn("bash", [path.join(process.cwd(), "scripts", "backup.sh")], { env: process.env, timeout: 10 * 60_000 });
    p.stdout.on("data", (d) => (output += d));
    p.stderr.on("data", (d) => (output += d));
    p.on("error", (e) => resolve({ ok: false, output: e.message }));
    p.on("exit", (code) => resolve({ ok: code === 0, output: output.slice(-2000) }));
  });
}

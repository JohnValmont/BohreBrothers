import "server-only";
import type { Prisma } from "@prisma/client";
import { db, type Tx } from "./db";
import { clientIp } from "./auth";

/** JSON-safe copy: Decimals and Dates become strings; secrets are stripped. */
export function snapshot(obj: unknown): Prisma.InputJsonValue {
  return JSON.parse(
    JSON.stringify(obj, (k, v) => (/(passwordHash|Enc|Hash)$/.test(k) ? undefined : v)),
  ) as Prisma.InputJsonValue;
}

export async function audit(
  entry: { actorId?: string | null; action: string; entity: string; entityId?: string | null; summary?: string; before?: unknown; after?: unknown },
  tx: Tx | typeof db = db,
) {
  let ip: string | undefined;
  try { ip = await clientIp(); } catch { ip = undefined; }
  await tx.auditLog.create({
    data: {
      actorId: entry.actorId ?? null,
      action: entry.action,
      entity: entry.entity,
      entityId: entry.entityId ?? null,
      summary: entry.summary,
      before: entry.before === undefined ? undefined : snapshot(entry.before),
      after: entry.after === undefined ? undefined : snapshot(entry.after),
      ip,
    },
  });
}

"use server";

import { revalidatePath } from "next/cache";
import { requireUser } from "@/lib/server/auth";
import { run, type ActionResult } from "@/lib/server/action";
import { db } from "@/lib/server/db";

export async function markRead(id?: string): Promise<ActionResult> {
  return run(async () => {
    const user = await requireUser();
    await db.notification.updateMany({ where: { ...(id ? { id } : {}), readAt: null, OR: [{ userId: null }, { userId: user.id }] }, data: { readAt: new Date() } });
    revalidatePath("/admin", "layout");
  }, id ? "Marked read" : "All marked read");
}

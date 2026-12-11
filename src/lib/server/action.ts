import "server-only";
import { Prisma } from "@prisma/client";
import { ZodError } from "zod";
import { AuthError } from "./auth";
import { BusinessError } from "./services/billing";
import { UploadError } from "./storage";
import { fieldErrors } from "@/lib/validation";

export type ActionResult<T = undefined> = { ok: true; data?: T; message?: string } | { ok: false; error: string; fields?: Record<string, string> };

/** Runs a mutation and turns expected failures into friendly messages; unexpected ones are logged, not leaked. */
export async function run<T>(fn: () => Promise<T>, message?: string): Promise<ActionResult<T>> {
  try {
    const data = await fn();
    return { ok: true, data, message };
  } catch (e) {
    if (e instanceof ZodError) return { ok: false, error: "Please fix the highlighted fields.", fields: fieldErrors(e) };
    if (e instanceof AuthError || e instanceof BusinessError || e instanceof UploadError) return { ok: false, error: e.message };
    if (e instanceof Prisma.PrismaClientKnownRequestError) {
      if (e.code === "P2002") return { ok: false, error: `That ${String((e.meta?.target as string[] | undefined)?.join(", ") ?? "value").replace(/Hash$/, "")} already exists.` };
      if (e.code === "P2025") return { ok: false, error: "Record not found — it may have been deleted." };
      if (e.code === "P2003") return { ok: false, error: "This record is linked to others and cannot be removed." };
    }
    if (e && typeof e === "object" && "digest" in e && String((e as { digest: string }).digest).startsWith("NEXT_REDIRECT")) throw e;
    console.error("[action]", e);
    return { ok: false, error: "Something went wrong. Please try again." };
  }
}

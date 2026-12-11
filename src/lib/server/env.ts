import "server-only";
import { z } from "zod";

const schema = z.object({
  DATABASE_URL: z.string().min(1),
  // Render sets RENDER_EXTERNAL_URL; elsewhere set APP_URL to the public https address.
  APP_URL: z.string().url().default(process.env.RENDER_EXTERNAL_URL ?? "http://localhost:3000"),
  ENCRYPTION_KEY: z.string().refine((k) => parseKey(k) !== null, "ENCRYPTION_KEY must be 32 bytes: 64 hex characters (openssl rand -hex 32) or base64"),
  HMAC_KEY: z.string().min(32),
  CRON_SECRET: z.string().min(8),
  STORAGE_DIR: z.string().default("./storage"),
  MAX_UPLOAD_MB: z.coerce.number().default(8),
  // S3-compatible object storage for uploads (required on Vercel). Leave S3_BUCKET empty to use STORAGE_DIR.
  S3_BUCKET: z.string().optional().transform((v) => v || undefined),
  S3_REGION: z.string().default("auto"),
  S3_ENDPOINT: z.string().url().optional().or(z.literal("").transform(() => undefined)),
  S3_ACCESS_KEY_ID: z.string().optional(),
  S3_SECRET_ACCESS_KEY: z.string().optional(),
  S3_FORCE_PATH_STYLE: z.enum(["true", "false", ""]).optional().transform((v) => v === "true"),
  S3_PREFIX: z.string().default("uploads/"),
  SMTP_HOST: z.string().optional(),
  SMTP_PORT: z.coerce.number().optional(),
  SMTP_USER: z.string().optional(),
  SMTP_PASS: z.string().optional(),
  SMTP_FROM: z.string().optional(),
  NOTIFY_EMAIL: z.string().optional(),
  WHATSAPP_TOKEN: z.string().optional(),
  WHATSAPP_PHONE_ID: z.string().optional(),
  ANTHROPIC_API_KEY: z.string().optional(),
  OCR_VISION_MODEL: z.string().default("claude-opus-5-5"),
});

/** 32-byte key from 64 hex chars or base64 (Render's generateValue produces base64). */
export function parseKey(k: string): Buffer | null {
  if (/^[0-9a-f]{64}$/i.test(k)) return Buffer.from(k, "hex");
  if (/^[A-Za-z0-9+/_-]{43}=?$/.test(k)) {
    const b = Buffer.from(k.replace(/-/g, "+").replace(/_/g, "/"), "base64");
    return b.length === 32 ? b : null;
  }
  return null;
}

let cached: z.infer<typeof schema> | null = null;
export function env() {
  if (!cached) {
    const parsed = schema.safeParse(process.env);
    if (!parsed.success) {
      throw new Error("Invalid environment: " + parsed.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; "));
    }
    cached = parsed.data;
  }
  return cached;
}

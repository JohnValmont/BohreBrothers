import "server-only";
import type { Transporter } from "nodemailer";
import { env } from "./env";

export type Delivery = { channel: "email" | "whatsapp"; to: string; ok: boolean; error?: string; at: string };

// nodemailer is loaded on the first email, not with every page that can send one.
let transport: Transporter | null = null;

export const emailConfigured = () => !!env().SMTP_HOST;

export async function sendEmail(to: string, subject: string, text: string, attachments?: { filename: string; content: Buffer }[]): Promise<Delivery> {
  const e = env();
  const at = new Date().toISOString();
  if (!e.SMTP_HOST) return { channel: "email", to, ok: false, error: "SMTP not configured", at };
  try {
    const nodemailer = (await import("nodemailer")).default;
    transport ??= nodemailer.createTransport({ host: e.SMTP_HOST, port: e.SMTP_PORT ?? 587, secure: (e.SMTP_PORT ?? 587) === 465, auth: e.SMTP_USER ? { user: e.SMTP_USER, pass: e.SMTP_PASS } : undefined });
    await transport.sendMail({ from: e.SMTP_FROM ?? e.SMTP_USER, to, subject, text, attachments });
    return { channel: "email", to, ok: true, at };
  } catch (err) {
    return { channel: "email", to, ok: false, error: (err as Error).message, at };
  }
}

/**
 * WhatsApp Cloud API (Meta). Business-initiated messages outside a 24h window must use an approved template;
 * set WHATSAPP_TEMPLATE to its name. Without credentials this is a no-op that reports "not configured".
 */
export async function sendWhatsApp(toIndianMobile: string, text: string): Promise<Delivery> {
  const e = env();
  const at = new Date().toISOString();
  const to = `91${toIndianMobile}`;
  if (!e.WHATSAPP_TOKEN || !e.WHATSAPP_PHONE_ID) return { channel: "whatsapp", to, ok: false, error: "WhatsApp not configured", at };
  try {
    const template = process.env.WHATSAPP_TEMPLATE;
    const body = template
      ? { messaging_product: "whatsapp", to, type: "template", template: { name: template, language: { code: "en" }, components: [{ type: "body", parameters: [{ type: "text", text }] }] } }
      : { messaging_product: "whatsapp", to, type: "text", text: { body: text } };
    const res = await fetch(`https://graph.facebook.com/v21.0/${e.WHATSAPP_PHONE_ID}/messages`, {
      method: "POST", headers: { Authorization: `Bearer ${e.WHATSAPP_TOKEN}`, "Content-Type": "application/json" }, body: JSON.stringify(body),
    });
    return { channel: "whatsapp", to, ok: res.ok, error: res.ok ? undefined : `HTTP ${res.status}`, at };
  } catch (err) {
    return { channel: "whatsapp", to, ok: false, error: (err as Error).message, at };
  }
}

/** Click-to-chat link the staff can open to send a message from their own WhatsApp (works with no API setup). */
export const waLink = (mobile: string, text: string) => `https://wa.me/91${mobile}?text=${encodeURIComponent(text)}`;

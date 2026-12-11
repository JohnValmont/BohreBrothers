import type { MetadataRoute } from "next";
import { db } from "@/lib/server/db";

export const revalidate = 3600;

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const base = process.env.APP_URL ?? process.env.RENDER_EXTERNAL_URL ?? "http://localhost:3000";
  const models = await db.vehicleModel.findMany({ where: { published: true }, select: { slug: true, updatedAt: true } }).catch(() => []);
  const entry = (path: string, lastModified = new Date()) => ({
    url: `${base}/en${path}`, lastModified,
    alternates: { languages: { en: `${base}/en${path}`, hi: `${base}/hi${path}` } },
  });
  return [entry(""), ...models.map((m) => entry(`/models/${m.slug}`, m.updatedAt))];
}

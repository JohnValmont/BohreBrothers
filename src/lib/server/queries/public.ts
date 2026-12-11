import "server-only";
import { cache } from "react";
import { db } from "../db";

export const getAgency = cache(async () => db.agencyProfile.findUnique({ where: { id: 1 } }));

export const getPublishedModels = cache(async () =>
  db.vehicleModel.findMany({
    where: { published: true },
    orderBy: [{ featured: "desc" }, { sortOrder: "asc" }, { basePrice: "asc" }],
    include: { variants: { orderBy: { price: "asc" } } },
  }),
);

export type PublicModel = Awaited<ReturnType<typeof getPublishedModels>>[number];
export type ModelColor = { name: string; hex: string };
export const colorsOf = (m: { colors: unknown }) => (Array.isArray(m.colors) ? (m.colors as ModelColor[]) : []);

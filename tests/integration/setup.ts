import { db } from "@/lib/server/db";

export async function resetDb() {
  const tables = await db.$queryRaw<{ tablename: string }[]>`SELECT tablename FROM pg_tables WHERE schemaname='public' AND tablename <> '_prisma_migrations'`;
  await db.$executeRawUnsafe(`TRUNCATE ${tables.map((t) => `"${t.tablename}"`).join(", ")} RESTART IDENTITY CASCADE`);
}

export async function fixtures() {
  await db.agencyProfile.create({
    data: { name: "Bohre Brothers EV", legalName: "Bohre Brothers Electric Vehicles", gstin: "23ABCDE1234F1Z5", stateCode: "23", stateName: "Madhya Pradesh", addressLine1: "1 Test Rd", city: "Gwalior", pincode: "474001", phone: "9826000000" },
  });
  const user = await db.user.create({ data: { name: "Tester", email: "t@example.com", passwordHash: "x", role: "OWNER", commissionPct: "1" } });
  const model = await db.vehicleModel.create({
    data: { slug: "volt-x", name: "Volt X", brand: "Test", taglineEn: "", taglineHi: "", descriptionEn: "", descriptionHi: "", basePrice: "105000", rangeKm: 120, topSpeedKmph: 70, batteryKwh: "3", batteryType: "LFP", motorWatt: 2500, chargeHours: "4", colors: [] },
  });
  const unit = await db.vehicleUnit.create({ data: { modelId: model.id, color: "Red", chassisNo: "MD9TEST0000000001", motorNo: "M1", batteryNo: "B1", purchasePrice: "85000", purchaseDate: new Date("2026-01-01") } });
  const unit2 = await db.vehicleUnit.create({ data: { modelId: model.id, color: "Blue", chassisNo: "MD9TEST0000000002", motorNo: "M2", batteryNo: "B2", purchasePrice: "85000", purchaseDate: new Date("2026-01-01") } });
  const customer = await db.customer.create({ data: { name: "Asha Verma", phone: "9826012345", stateCode: "23", city: "Gwalior" } });
  return { user, model, unit, unit2, customer, actor: { id: user.id, name: user.name } };
}

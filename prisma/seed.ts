/**
 * Demo data for Bohre Brothers EV. Run: npm run db:seed  (wipes all tables first!)
 * Everything is generated relative to today's date so dashboards look live.
 * All sales go through the real billing/EMI services, so totals, ledger and schedules are consistent.
 */
import { PrismaClient } from "@prisma/client";
import { hashPassword } from "@/lib/server/auth";
import { encryptString, blindIndex } from "@/lib/server/crypto";
import { createDraft, issueInvoice, recordInvoicePayment } from "@/lib/server/services/billing";
import { recordEmiPayment } from "@/lib/server/services/emi";
import { SYSTEM_CATEGORIES } from "@/lib/server/services/ledger";
import { addDays, addMonthsClamped, dateOnly, todayIST, toISODate } from "@/lib/core/dates";
import { gstinCheckDigit } from "@/lib/core/gst";
import { verhoeffDigit } from "@/lib/core/ids";
import { D } from "@/lib/core/money";
import { DEFAULT_TEMPLATE } from "@/lib/invoice-template";
import type { InvoiceInput } from "@/lib/validation";

const db = new PrismaClient();

// Deterministic PRNG so every seed run produces the same demo.
let s = 20261211;
const rnd = () => ((s = (s * 1664525 + 1013904223) % 4294967296) / 4294967296);
const pick = <T,>(a: readonly T[]) => a[Math.floor(rnd() * a.length)];
const int = (lo: number, hi: number) => lo + Math.floor(rnd() * (hi - lo + 1));
const chance = (p: number) => rnd() < p;

const today = todayIST();

async function seedOwnerMoney(owner: { id: string; name: string }, accountant: { id: string; name: string }, cat: (type: "INCOME" | "EXPENSE", name: string) => Promise<string>) {
  const { balances } = await import("@/lib/server/queries/money");
  const { closeDay } = await import("@/lib/server/services/money");
  const today = todayIST();
  const start = addDays(addMonthsClamped(today, -13), -20); // before the first stock purchase
  await db.moneyMovement.createMany({ data: [
    { kind: "OPENING", account: "CASH", amount: "45000", date: start, notes: "Opening cash in drawer", createdById: owner.id },
    { kind: "OPENING", account: "BANK", amount: "1850000", date: start, notes: "Opening balance, SBI current account", createdById: owner.id },
    { kind: "CAPITAL", account: "BANK", amount: "1700000", date: addDays(start, 10), notes: "Capital from Rajesh Bohre for festive stock", createdById: owner.id },
  ] });
  for (let mo = 12; mo >= 0; mo--) {
    const d = addMonthsClamped(today, -mo, 7);
    if (d <= today) await db.moneyMovement.create({ data: { kind: "DRAWING", account: "BANK", amount: "45000", date: d, notes: "Household expenses (owner)", createdById: owner.id } });
  }
  // Weekly cash deposit: keep about ₹30,000 in the drawer, bank the rest
  for (let day = addDays(start, 7); day < today; day = addDays(day, 7)) {
    const cash = (await balances(day)).CASH;
    if (cash.gt(60000)) {
      const amt = cash.minus(30000).div(1000).floor().times(1000);
      await db.moneyMovement.create({ data: { kind: "TRANSFER", account: "CASH", toAccount: "BANK", amount: amt.toFixed(2), date: day, notes: "Cash deposited in bank", createdById: accountant.id } });
    }
  }
  const budgets: [string, number][] = [["Rent", 28000], ["Salary", 66000], ["Electricity", 10000], ["Marketing", 10000], ["Office Supplies", 1500], ["Repairs & Maintenance", 5000]];
  for (const [name, monthly] of budgets) await db.budget.create({ data: { categoryId: await cat("EXPENSE", name), monthly: String(monthly) } });
  const thisMonth = toISODate(today).slice(0, 7);
  const bills = [
    { name: "Showroom rent", category: "Rent", amount: "28000", dueDay: 5, mode: "BANK_TRANSFER", party: "Shri Ramnarayan Properties", lastPaidMonth: thisMonth },
    { name: "Staff salaries", category: "Salary", amount: "66000", dueDay: 1, mode: "BANK_TRANSFER", party: "Staff payroll", lastPaidMonth: thisMonth },
    { name: "Electricity", category: "Electricity", amount: "9000", dueDay: 12, mode: "UPI", party: "MPMKVVCL", lastPaidMonth: today.getUTCDate() >= 12 ? thisMonth : null },
    { name: "Internet & phone", category: "Other Expense", amount: "1199", dueDay: 10, mode: "UPI", party: "Airtel", lastPaidMonth: null },
    { name: "Cleaning & water", category: "Other Expense", amount: "1500", dueDay: 20, mode: "CASH", party: "Ramu (cleaner)", lastPaidMonth: null },
  ] as const;
  for (const b of bills) {
    const { category, ...rest } = b;
    await db.recurringBill.create({ data: { ...rest, categoryId: await cat("EXPENSE", category) } });
  }
  // Day closes for the last six days: mostly matched, one short, one small excess
  const variances = [0, -500, 0, 0, 120, 0];
  for (let i = 6; i >= 1; i--) {
    const day = addDays(today, -i);
    const cash = (await balances(day)).CASH;
    await closeDay({ date: toISODate(day), counted: (cash.plus(variances[6 - i]).isNegative() ? D(0) : cash.plus(variances[6 - i])).toFixed(2), notes: variances[6 - i] < 0 ? "Short — checking with counter staff" : null }, i % 2 ? accountant : owner);
  }
}

async function wipe() {
  const tables = await db.$queryRaw<{ tablename: string }[]>`SELECT tablename FROM pg_tables WHERE schemaname='public' AND tablename <> '_prisma_migrations'`;
  await db.$executeRawUnsafe(`TRUNCATE ${tables.map((t) => `"${t.tablename}"`).join(", ")} RESTART IDENTITY CASCADE`);
}

const FIRST = ["Ramesh", "Suresh", "Anita", "Pooja", "Vikram", "Rahul", "Neha", "Sunita", "Amit", "Deepak", "Kavita", "Manoj", "Priya", "Sanjay", "Ritu", "Arjun", "Meena", "Rakesh", "Sneha", "Gaurav", "Komal", "Ajay", "Seema", "Rohit", "Shalini", "Pankaj", "Nisha", "Vijay", "Asha", "Mukesh", "Divya", "Harish", "Rekha", "Nitin", "Geeta", "Aakash", "Jyoti", "Lokesh", "Mamta", "Yogesh", "Kiran", "Sachin", "Preeti", "Tarun", "Usha"];
const LAST = ["Sharma", "Verma", "Gupta", "Kushwah", "Tomar", "Rajput", "Jain", "Yadav", "Bhadoria", "Sikarwar", "Agrawal", "Mishra", "Tiwari", "Chauhan", "Gurjar", "Pandey", "Saxena", "Rathore", "Dubey", "Shrivastava"];
const AREAS = [["Lashkar", "474001"], ["Thatipur", "474011"], ["Morar", "474006"], ["City Centre", "474002"], ["Gola Ka Mandir", "474005"], ["Hazira", "474003"], ["Kampoo", "474009"], ["DD Nagar", "474020"], ["Murar Cantt", "474006"], ["Sithouli", "474005"]];

const aadhaar = () => { const b = String(int(2, 9)) + Array.from({ length: 10 }, () => int(0, 9)).join(""); return b + verhoeffDigit(b); };
const pan = (last: string) => `${pick(["A", "B", "C", "D"])}${pick(["K", "L", "M", "P"])}${pick(["Q", "R", "S"])}P${last[0]}${int(1000, 9999)}${pick(["A", "F", "K", "Z"])}`;
const phone = () => `${pick(["98", "97", "94", "88", "70", "62", "99"])}${int(10000000, 99999999)}`;

const unitDetails = (u: { color: string; chassisNo: string; motorNo: string; batteryNo: string; chargerNo: string | null }) =>
  [`Colour: ${u.color}`, `Chassis ${u.chassisNo}`, `Motor ${u.motorNo}`, `Battery ${u.batteryNo}`, u.chargerNo ? `Charger ${u.chargerNo}` : null].filter(Boolean).join(" · ");

async function main() {
  console.log("Seeding Bohre Brothers demo data…");
  await wipe();

  // ── Agency (placeholders — replace in Settings) ──
  const g14 = "23AAKFB4821C1Z";
  await db.agencyProfile.create({
    data: {
      name: "Bohre Brothers EV", legalName: "Bohre Brothers Electric Vehicles", gstin: g14 + gstinCheckDigit(g14), pan: "AAKFB4821C",
      stateCode: "23", stateName: "Madhya Pradesh", addressLine1: "Shop 4–6, Jhansi Road", addressLine2: "Near Gola Ka Mandir Chauraha",
      city: "Gwalior", pincode: "474005", phone: "9826012345", whatsapp: "9826012345", email: "sales@bohrebrothers.example",
      website: "https://bohrebrothers.example", bankName: "State Bank of India", bankAccount: "XXXXXXXX4821", bankIfsc: "SBIN0001234", upiId: "bohrebrothers@sbi",
      latitude: "26.218287", longitude: "78.182831",
      mapEmbedUrl: "https://www.google.com/maps?q=26.218287,78.182831&z=15&output=embed",
      invoicePrefix: "BB", reminderDaysBefore: 3,
    },
  });

  // ── Users ──
  const pw = await hashPassword("Demo@12345");
  const owner = await db.user.create({ data: { name: "Rajesh Bohre", email: "owner@bohre.demo", phone: "9826012345", passwordHash: pw, role: "OWNER" } });
  const manager = await db.user.create({ data: { name: "Mahesh Bohre", email: "manager@bohre.demo", phone: "9826054321", passwordHash: pw, role: "MANAGER", commissionPct: "0.50" } });
  const accountant = await db.user.create({ data: { name: "Sunita Jain", email: "accounts@bohre.demo", phone: "9425011122", passwordHash: pw, role: "ACCOUNTANT" } });
  const staff1 = await db.user.create({ data: { name: "Ankit Tomar", email: "staff@bohre.demo", phone: "7000123456", passwordHash: pw, role: "STAFF", commissionPct: "1.00" } });
  const staff2 = await db.user.create({ data: { name: "Priya Kushwah", email: "priya@bohre.demo", phone: "7000654321", passwordHash: pw, role: "STAFF", commissionPct: "1.00" } });
  const sellers = [manager, staff1, staff2, staff1, staff2];

  for (const name of SYSTEM_CATEGORIES.INCOME) await db.category.create({ data: { name, type: "INCOME", system: true } });
  for (const name of SYSTEM_CATEGORIES.EXPENSE) await db.category.create({ data: { name, type: "EXPENSE", system: true } });
  const cat = async (type: "INCOME" | "EXPENSE", name: string) => (await db.category.findUniqueOrThrow({ where: { name_type: { name, type } } })).id;

  await db.invoiceTemplate.create({ data: { name: "Classic green", isDefault: true, config: DEFAULT_TEMPLATE } });
  await db.invoiceTemplate.create({ data: { name: "Minimal mono", config: { ...DEFAULT_TEMPLATE, primary: "#111111", accent: "#555555", layout: "minimal", font: "NotoSans" } } });

  // ── Suppliers ──
  const suppliers = await Promise.all([
    db.supplier.create({ data: { name: "Central India EV Distributors", gstin: "23AAACC" + "1234D1Z" + gstinCheckDigit("23AAACC1234D1Z"), phone: "7312555000", address: "Industrial Area, Indore", contactPerson: "Vinod Mehta", email: "orders@ciev.example" } }),
    db.supplier.create({ data: { name: "Volt Mobility Wholesale", gstin: "09AABCV" + "5678E1Z" + gstinCheckDigit("09AABCV5678E1Z"), phone: "5122444000", address: "Transport Nagar, Kanpur", contactPerson: "Shalini Gupta" } }),
    db.supplier.create({ data: { name: "Gwalior Battery & Accessories", gstin: "23AAGFG" + "4321H1Z" + gstinCheckDigit("23AAGFG4321H1Z"), phone: "7512333000", address: "Dal Bazar, Gwalior", contactPerson: "Anil Jain" } }),
  ]);

  // ── Catalogue (placeholder line-up; replace with the brands you actually carry) ──
  const modelDefs = [
    { slug: "saarthi-lite", name: "Saarthi Lite", category: "LOW_SPEED", price: 54999, cost: 45200, range: 80, top: 25, kwh: "1.80", type: "Lithium-ion NMC", motor: 250, charge: "5.0", reg: false, featured: false,
      colors: [["Pearl White", "#eef0ec"], ["Sky Blue", "#5aa7d6"], ["Cherry Red", "#c0392b"]],
      tEn: "No licence, no registration — perfect for students and short city trips.", tHi: "न लाइसेंस, न रजिस्ट्रेशन — छात्रों और छोटी दूरी के लिए बढ़िया।",
      dEn: "A light, easy scooter for daily errands. Top speed is limited to 25 km/h, so it needs no registration or driving licence. Removable battery charges from any home socket.",
      dHi: "रोज़ के कामों के लिए हल्का, आसान स्कूटर। टॉप स्पीड 25 किमी/घं. तक सीमित है, इसलिए रजिस्ट्रेशन या ड्राइविंग लाइसेंस की ज़रूरत नहीं। निकालने योग्य बैटरी किसी भी घरेलू सॉकेट से चार्ज होती है।",
      variants: [] as [string, number, string, number][] },
    { slug: "volta-city", name: "Volta City", category: "SCOOTER", price: 89999, cost: 74800, range: 110, top: 60, kwh: "2.50", type: "Lithium LFP", motor: 1500, charge: "4.5", reg: true, featured: false,
      colors: [["Matte Grey", "#6d7470"], ["Saffron", "#e2702a"], ["Ivory", "#efe8d8"]],
      tEn: "The everyday family scooter. Big boot, comfortable seat, LFP battery.", tHi: "रोज़ की फैमिली स्कूटर। बड़ी डिक्की, आरामदायक सीट, LFP बैटरी।",
      dEn: "Volta City is built for Indian roads and families: 26-litre boot, 165 mm ground clearance, and a long-life LFP battery rated for 2,000+ cycles.",
      dHi: "वोल्टा सिटी भारतीय सड़कों और परिवारों के लिए बनी है: 26 लीटर डिक्की, 165 मिमी ग्राउंड क्लीयरेंस, और 2,000+ साइकिल वाली लंबी उम्र की LFP बैटरी।",
      variants: [["Standard", 89999, "2.50", 110], ["Plus", 99999, "3.00", 130]] as [string, number, string, number][] },
    { slug: "volta-pro", name: "Volta Pro", category: "SCOOTER", price: 124999, cost: 103500, range: 151, top: 85, kwh: "3.40", type: "Lithium NMC", motor: 3500, charge: "5.5", reg: true, featured: true,
      colors: [["Bohre Green", "#0b4f3c"], ["Midnight", "#1d2733"], ["Racing Red", "#b42318"], ["Pearl White", "#eef0ec"]],
      tEn: "Our best-seller. 151 km range, connected dashboard, fast and quiet.", tHi: "हमारी सबसे ज़्यादा बिकने वाली। 151 किमी रेंज, कनेक्टेड डैशबोर्ड, तेज़ और शांत।",
      dEn: "Volta Pro has a 3.4 kWh battery for real-world 110–130 km, a 7-inch connected display, reverse mode, disc brakes front and rear, and a 3-year battery warranty.",
      dHi: "वोल्टा प्रो में 3.4 kWh बैटरी है जो असल में 110–130 किमी चलती है, 7-इंच कनेक्टेड डिस्प्ले, रिवर्स मोड, आगे-पीछे डिस्क ब्रेक और 3 साल की बैटरी वारंटी।",
      variants: [["Pro", 124999, "3.40", 151], ["Pro Max", 139999, "4.00", 175]] as [string, number, string, number][] },
    { slug: "raftaar-r1", name: "Raftaar R1", category: "MOTORCYCLE", price: 149999, cost: 124500, range: 160, top: 95, kwh: "4.00", type: "Lithium NMC", motor: 5000, charge: "6.0", reg: true, featured: false,
      colors: [["Stealth Black", "#1b1e1d"], ["Volt Lime", "#9cc33a"]],
      tEn: "An electric motorcycle for daily commutes that feel like weekends.", tHi: "रोज़ के सफ़र के लिए इलेक्ट्रिक मोटरसाइकिल, जो वीकेंड जैसा मज़ा दे।",
      dEn: "Raftaar R1 delivers instant torque, three ride modes and 160 km certified range. Built with a steel trellis frame and dual-channel ABS.",
      dHi: "रफ़्तार R1 तुरंत टॉर्क, तीन राइड मोड और 160 किमी प्रमाणित रेंज देती है। स्टील ट्रेलिस फ्रेम और ड्यूल-चैनल ABS के साथ।",
      variants: [] },
    { slug: "shakti-cargo", name: "Shakti Cargo", category: "CARGO", price: 104999, cost: 87000, range: 120, top: 55, kwh: "3.00", type: "Lithium LFP", motor: 2000, charge: "5.0", reg: true, featured: false,
      colors: [["Utility Yellow", "#e0b52a"], ["Fleet White", "#e9ecea"]],
      tEn: "Delivery-ready: 150 kg payload, rear carrier box, low running cost.", tHi: "डिलीवरी के लिए तैयार: 150 किलो भार, पीछे कैरियर बॉक्स, कम खर्च।",
      dEn: "Shakti Cargo is made for kirana deliveries, milk, courier and food businesses. Reinforced chassis, 150 kg payload and a lockable rear box.",
      dHi: "शक्ति कार्गो किराना, दूध, कूरियर और फ़ूड डिलीवरी के लिए बनी है। मज़बूत चेसिस, 150 किलो भार और ताला लगने वाला बॉक्स।",
      variants: [] },
    { slug: "saarthi-plus", name: "Saarthi Plus", category: "SCOOTER", price: 72999, cost: 60500, range: 95, top: 45, kwh: "2.00", type: "Lithium-ion NMC", motor: 1200, charge: "4.0", reg: true, featured: false,
      colors: [["Mint", "#9ad3bc"], ["Graphite", "#3b4240"], ["Rose", "#d98a9a"]],
      tEn: "Light, nimble and affordable — a first scooter for college or office.", tHi: "हल्की, फुर्तीली और किफ़ायती — कॉलेज या ऑफ़िस के लिए पहली स्कूटर।",
      dEn: "Saarthi Plus weighs just 82 kg, has a low seat height of 760 mm and an app that shows battery level and trip history.",
      dHi: "सारथी प्लस का वज़न केवल 82 किलो है, सीट की ऊँचाई 760 मिमी, और ऐप जो बैटरी लेवल और ट्रिप हिस्ट्री दिखाता है।",
      variants: [] },
  ] as const;

  type ModelDef = (typeof modelDefs)[number];
  const models: (Awaited<ReturnType<typeof createModel>> & { def: ModelDef })[] = [];
  async function createModel(data: Parameters<typeof db.vehicleModel.create>[0]["data"]) { return db.vehicleModel.create({ data, include: { variants: true } }); }
  for (const [i, m] of modelDefs.entries()) {
    const model = await createModel({
        slug: m.slug, name: m.name, brand: "Bohre Select", category: m.category, taglineEn: m.tEn, taglineHi: m.tHi, descriptionEn: m.dEn, descriptionHi: m.dHi,
        basePrice: String(m.price), rangeKm: m.range, topSpeedKmph: m.top, batteryKwh: m.kwh, batteryType: m.type, motorWatt: m.motor, chargeHours: m.charge,
        colors: m.colors.map(([name, hex]) => ({ name, hex })), registrationRequired: m.reg, featured: m.featured, sortOrder: i,
        warrantyYears: 3, batteryWarrantyYears: m.category === "LOW_SPEED" ? 2 : 3,
        variants: { create: m.variants.map(([name, price, kwh, range]) => ({ name, price: String(price), batteryKwh: kwh, rangeKm: range })) },
    });
    models.push({ ...model, def: m });
  }

  // ── Purchases & stock: monthly restocks over the last 13 months ──
  const units: { id: string; modelIdx: number; color: string; purchaseDate: Date; variantId: string | null; price: number }[] = [];
  let serial = 1;
  for (let mo = 12; mo >= 0; mo--) {
    const billDate = addDays(addMonthsClamped(today, -mo), -int(0, 10));
    const supplier = suppliers[mo % 2];
    const lines: { modelIdx: number; qty: number }[] = models.map((_, idx) => ({ modelIdx: idx, qty: mo === 0 ? int(1, 3) : int(1, 2) + (idx === 2 || idx === 1 ? 1 : 0) }));
    const totalCost = lines.reduce((a, l) => a + l.qty * models[l.modelIdx].def.cost, 0);
    if (!totalCost) continue;
    const purchase = await db.purchase.create({
      data: {
        supplierId: supplier.id, billNo: `${supplier.name.split(" ")[0].toUpperCase()}/${billDate.getUTCFullYear()}/${String(1000 + mo * 7).slice(-4)}`,
        billDate, taxable: String(totalCost), gstAmount: D(totalCost).times(0.05).toFixed(2), total: D(totalCost).times(1.05).toFixed(2),
        amountPaid: mo === 0 ? D(totalCost).times(0.5).toFixed(2) : D(totalCost).times(1.05).toFixed(2), status: mo === 0 ? "RECEIVED" : "PAID",
      },
    });
    // Supplier paid on 7–25 day credit (the current month's bill is half paid on delivery)
    const paidOn = mo === 0 ? billDate : addDays(billDate, int(7, 25));
    await db.supplierPayment.create({ data: { purchaseId: purchase.id, amount: purchase.amountPaid, paidOn: paidOn > today ? today : paidOn, mode: "BANK_TRANSFER", reference: `UTR${int(10000000, 99999999)}` } });
    if (mo !== 0) {
      await db.transaction.create({ data: { type: "EXPENSE", categoryId: await cat("EXPENSE", "Transport & Freight"), amount: String(1500 + lines.reduce((a, l) => a + l.qty, 0) * 450), date: billDate, mode: "BANK_TRANSFER", party: supplier.name, notes: "Freight on stock delivery" } });
    }
    for (const l of lines) {
      const md = models[l.modelIdx];
      for (let q = 0; q < l.qty; q++) {
        const color = pick(md.def.colors as readonly (readonly [string, string])[])[0];
        const variant = md.variants.length ? pick(md.variants) : null;
        const sn = String(serial++).padStart(6, "0");
        const yearCode = "RSTV"[Math.min(3, Math.max(0, billDate.getUTCFullYear() - 2024))];
        const u = await db.vehicleUnit.create({
          data: {
            modelId: md.id, variantId: variant?.id, color, chassisNo: `MD9BB${md.def.slug.slice(0, 2).toUpperCase()}${yearCode}1${int(1, 9)}${sn}`.slice(0, 17).padEnd(17, "0"),
            motorNo: `BLDC${md.def.motor}-${sn}`, batteryNo: `${md.def.type.includes("LFP") ? "LFP" : "NMC"}${md.def.kwh.replace(".", "")}-${sn}`, chargerNo: `CHG-${sn}`,
            purchasePrice: String(variant ? Math.round(md.def.cost * Number(variant.price) / md.def.price) : md.def.cost), supplierId: supplier.id, purchaseId: purchase.id, purchaseDate: billDate,
          },
        });
        units.push({ id: u.id, modelIdx: l.modelIdx, color, purchaseDate: billDate, variantId: variant?.id ?? null, price: variant ? Number(variant.price) : md.def.price });
      }
    }
  }

  // ── Customers ──
  const customers = [];
  for (let i = 0; i < 110; i++) {
    const first = FIRST[i % FIRST.length], last = pick(LAST);
    const [area, pin] = pick(AREAS);
    const up = i % 11 === 5; // a few customers from across the border in UP → IGST invoices
    const a = aadhaar(), p = pan(last);
    const withKyc = chance(0.85);
    customers.push(await db.customer.create({
      data: {
        name: `${first} ${last}`, phone: phone(), email: chance(0.4) ? `${first.toLowerCase()}.${last.toLowerCase()}${int(1, 99)}@example.com` : null,
        addressLine: `${int(1, 250)}, ${pick(["Gandhi Nagar", "Shivpuri Link Road", "Tansen Road", "Naka Chandrabadni", "Kailash Vihar", "Alkapuri", "Vinay Nagar"])}, ${area}`,
        city: up ? "Jhansi" : "Gwalior", state: up ? "Uttar Pradesh" : "Madhya Pradesh", stateCode: up ? "09" : "23", pincode: up ? "284001" : pin,
        dob: dateOnly(`${int(1965, 2004)}-${String(int(1, 12)).padStart(2, "0")}-${String(int(1, 28)).padStart(2, "0")}`),
        ...(withKyc ? { aadhaarEnc: encryptString(a), aadhaarLast4: a.slice(-4), aadhaarHash: blindIndex(a), panEnc: encryptString(p), panLast4: p.slice(-4), panHash: blindIndex(p) } : {}),
        nomineeName: chance(0.6) ? `${pick(FIRST)} ${last}` : null, nomineeRelation: pick(["Spouse", "Father", "Mother", "Son", "Brother"]), nomineePhone: chance(0.5) ? phone() : null,
        references: [{ name: `${pick(FIRST)} ${pick(LAST)}`, phone: phone(), relation: pick(["Friend", "Neighbour", "Colleague", "Relative"]) }],
        createdAt: addDays(today, -int(5, 380)),
      },
    }));
  }

  // ── Sales over the last 12 months (oldest first so invoice numbers run in date order) ──
  const saleDates = Array.from({ length: 118 }, () => addDays(today, -int(0, 360))).sort((a, b) => a.getTime() - b.getTime());
  const used = new Set<string>();
  let custIdx = 0;
  const emiPlans: { planId: string; profile: "good" | "late" | "partial" | "default" }[] = [];
  for (const date of saleDates) {
    const unit = units.find((u) => !used.has(u.id) && u.purchaseDate <= date);
    if (!unit) continue;
    used.add(unit.id);
    const customer = customers[custIdx++ % customers.length];
    const md = models[unit.modelIdx];
    const seller = pick(sellers);
    const actor = { id: seller.id, name: seller.name };
    const discount = chance(0.35) ? pick([1000, 1500, 2000, 2500, 3000]) : 0;
    const items: InvoiceInput["items"] = [
      { kind: "VEHICLE", description: `${md.name}${unit.variantId ? " " + md.variants.find((v) => v.id === unit.variantId)?.name : ""} — Electric ${md.category === "MOTORCYCLE" ? "Motorcycle" : "Scooter"}`, details: unitDetails(await db.vehicleUnit.findUniqueOrThrow({ where: { id: unit.id } })), hsn: "87116010", qty: "1", rate: String(unit.price), discount: discount ? String(discount) : undefined, gstRate: "5", unitId: unit.id },
    ];
    if (chance(0.6)) items.push({ kind: "ACCESSORY", description: "ISI-marked helmet", hsn: "65061010", qty: "1", rate: "1299", gstRate: "18" });
    if (chance(0.3)) items.push({ kind: "ACCESSORY", description: "Seat cover + floor mat set", hsn: "87149990", qty: "1", rate: "899", gstRate: "18" });
    if (md.def.reg) {
      items.push({ kind: "INSURANCE", description: "Insurance — 1 yr OD + 5 yr TP", qty: "1", rate: String(int(42, 68) * 100 + 50), gstRate: "0" });
      items.push({ kind: "REGISTRATION", description: "RTO registration & number plate (HSRP)", qty: "1", rate: String(pick([950, 1150, 1350])), gstRate: "0" });
    }
    const mode = pick(["CASH", "UPI", "UPI", "CARD", "BANK_TRANSFER", "IN_HOUSE_EMI", "IN_HOUSE_EMI", "IN_HOUSE_EMI", "FINANCE"] as const);
    const dateStr = toISODate(date);
    const input: InvoiceInput = {
      customerId: customer.id, invoiceDate: dateStr, placeOfSupply: customer.stateCode ?? "23", pricesIncludeGst: true, paymentMode: mode, items,
      sale: {
        salespersonId: seller.id,
        insurer: md.def.reg ? pick(["New India Assurance", "ICICI Lombard", "Bajaj Allianz", "HDFC ERGO"]) : undefined,
        policyNo: md.def.reg ? `${int(3000, 3999)}/${int(10000000, 99999999)}` : undefined,
        insuranceStart: md.def.reg ? dateStr : undefined,
        insuranceExpiry: md.def.reg ? toISODate(addDays(addMonthsClamped(date, 12), -1)) : undefined,
        financerName: mode === "FINANCE" ? pick(["IDFC First Bank", "Bajaj Finance", "Shriram Finance"]) : undefined,
        subsidyScheme: md.def.reg && chance(0.5) ? "State EV incentive (verify current scheme)" : undefined,
        subsidyAmount: undefined,
      },
    };
    let profile: "good" | "late" | "partial" | "default" = "good";
    if (mode === "IN_HOUSE_EMI") {
      const tenure = pick([12, 12, 18, 24]);
      input.emi = {
        downPayment: String(Math.round((unit.price * pick([0.2, 0.25, 0.3])) / 100) * 100), annualRate: pick(["10.5", "11.5", "12"]), method: chance(0.75) ? "FLAT" : "REDUCING",
        tenureMonths: tenure, firstDueDate: toISODate(addMonthsClamped(date, 1)), processingFee: "999", lateFeeType: pick(["FIXED", "FIXED", "PER_DAY"]), lateFeeValue: "250", graceDays: 3,
      };
      if (input.emi.lateFeeType === "PER_DAY") input.emi.lateFeeValue = "25";
      input.initialPayment = { mode: pick(["CASH", "UPI"]), amount: undefined };
      profile = pick(["good", "good", "good", "late", "late", "partial", "default"] as const);
    } else if (mode === "FINANCE") {
      input.initialPayment = { amount: String(Math.round(unit.price * 0.2 / 100) * 100), mode: "UPI" };
    } else {
      input.initialPayment = { amount: chance(0.85) ? undefined : String(Math.round(unit.price * 0.5 / 100) * 100), mode };
    }
    const draft = await createDraft(input, actor);
    const inv = await issueInvoice(draft.id, actor);
    // settle balances for non-EMI sales
    if (mode !== "IN_HOUSE_EMI") {
      const bal = D(inv.total).minus(inv.amountPaid);
      const recent = date > addDays(today, -20);
      if (bal.gt(0) && !(recent && chance(0.5))) {
        await recordInvoicePayment(inv.id, { amount: bal.toFixed(2), mode: mode === "FINANCE" ? "FINANCE" : mode, paidOn: toISODate(addDays(date, mode === "FINANCE" ? int(3, 9) : 0)), reference: mode === "FINANCE" ? "Loan disbursement" : undefined }, actor);
      }
    } else {
      const plan = await db.emiPlan.findFirstOrThrow({ where: { saleId: (await db.sale.findUniqueOrThrow({ where: { invoiceId: inv.id } })).id } });
      emiPlans.push({ planId: plan.id, profile });
    }
    // RTO progress for older sales
    if (md.def.reg) {
      const age = (today.getTime() - date.getTime()) / 86400000;
      await db.sale.update({
        where: { invoiceId: inv.id },
        data: age > 20
          ? { rtoStatus: "REGISTERED", rtoAppliedOn: addDays(date, 2), registrationNo: `MP07${pick(["Z", "Y", "X"])}${pick(["A", "B", "C", "D"])}${int(1000, 9999)}`, subsidyStatus: input.sale?.subsidyScheme ? pick(["CLAIMED", "RECEIVED"]) : "NOT_APPLICABLE" }
          : age > 5 ? { rtoStatus: "APPLIED", rtoAppliedOn: addDays(date, 2) } : {},
      });
    }
  }

  // ── EMI repayment history per behaviour profile ──
  for (const { planId, profile } of emiPlans) {
    const plan = await db.emiPlan.findUniqueOrThrow({ where: { id: planId }, include: { installments: { orderBy: { number: "asc" } } } });
    const actor = { id: accountant.id, name: accountant.name };
    const stopAfter = profile === "default" ? int(1, 3) : Infinity;
    for (const inst of plan.installments) {
      if (inst.number > stopAfter) break;
      const lateDays = profile === "late" ? int(5, 15) : profile === "partial" ? int(0, 8) : int(-2, 1);
      const paidOn = addDays(inst.dueDate, lateDays);
      if (paidOn > today) break;
      try {
        if (profile === "partial" && chance(0.4)) {
          await recordEmiPayment(planId, { amount: D(inst.amount).times(0.5).toFixed(0), mode: pick(["CASH", "UPI"]), paidOn: toISODate(paidOn) }, actor);
          const paidRest = addDays(paidOn, int(6, 14));
          if (paidRest <= today) {
            const fresh = await db.emiInstallment.findUniqueOrThrow({ where: { id: inst.id } });
            const rest = D(fresh.amount).minus(fresh.paidPrincipal).minus(fresh.paidInterest).plus(D(fresh.lateFeeCharged).minus(fresh.lateFeePaid));
            if (rest.gt(0)) await recordEmiPayment(planId, { amount: rest.plus(lateDays > 3 ? 250 : 0).toFixed(2), mode: "CASH", paidOn: toISODate(paidRest) }, actor).catch(() => recordEmiPayment(planId, { amount: rest.toFixed(2), mode: "CASH", paidOn: toISODate(paidRest) }, actor));
          }
        } else {
          const lateFee = lateDays > 3 ? (plan.lateFeeType === "PER_DAY" ? D(plan.lateFeeValue).times(lateDays) : D(plan.lateFeeValue)) : D(0);
          await recordEmiPayment(planId, { amount: D(inst.amount).plus(lateFee).toFixed(2), mode: pick(["CASH", "UPI", "UPI"]), paidOn: toISODate(paidOn), reference: chance(0.5) ? `UPI${int(100000, 999999)}` : undefined }, actor);
        }
      } catch (e) {
        console.warn(`  skipped EMI payment on plan ${planId} #${inst.number}: ${(e as Error).message}`);
      }
    }
  }

  // ── Manual expenses and other income, monthly for 12 months ──
  const exp = async (name: string, amount: number, date: Date, mode: "CASH" | "UPI" | "BANK_TRANSFER", party?: string, notes?: string) =>
    db.transaction.create({ data: { type: "EXPENSE", categoryId: await cat("EXPENSE", name), amount: String(amount), date, mode, party, notes, createdById: accountant.id } });
  for (let mo = 11; mo >= 0; mo--) {
    const m0 = addMonthsClamped(today, -mo, 1);
    const d = (day: number) => { const x = addDays(m0, day - 1); return x > today ? today : x; };
    await exp("Rent", 28000, d(5), "BANK_TRANSFER", "Shri Ramnarayan Properties", "Showroom rent");
    await exp("Salary", 22000 + 16000 + 14000 + 14000, d(1), "BANK_TRANSFER", "Staff payroll", "Accountant, 2 sales staff, 1 mechanic");
    await exp("Electricity", int(6200, 11800), d(12), "UPI", "MPMKVVCL", "Showroom + charging bay");
    if (chance(0.8)) await exp("Marketing", pick([3500, 5000, 8000, 12000, 15000]), d(int(8, 20)), "UPI", pick(["Dainik Bhaskar classifieds", "Meta ads", "Pamphlets & hoardings", "Local radio"]));
    await exp("Office Supplies", int(600, 2400), d(int(2, 25)), "CASH", "Stationery");
    if (chance(0.5)) await exp("Repairs & Maintenance", int(1500, 7500), d(int(10, 25)), "CASH", "Workshop tools & upkeep");
    await exp("Bank Charges", int(250, 900), d(28), "BANK_TRANSFER", "SBI", "POS + account charges");
    // service income (workshop)
    for (let k = 0; k < int(6, 14); k++) {
      await db.transaction.create({ data: { type: "INCOME", categoryId: await cat("INCOME", "Service"), amount: String(pick([350, 450, 600, 850, 1200, 1800])), date: d(int(1, 28)), mode: pick(["CASH", "UPI"]), party: `${pick(FIRST)} ${pick(LAST)}`, notes: pick(["Periodic service", "Brake pad replacement", "Tyre change", "Battery diagnostics", "Wiring repair"]), createdById: staff1.id } });
    }
    if (chance(0.6)) await db.transaction.create({ data: { type: "INCOME", categoryId: await cat("INCOME", "Insurance Commission"), amount: String(int(2500, 6500)), date: d(25), mode: "BANK_TRANSFER", party: "Insurance partners", createdById: accountant.id } });
  }
  // Commission paid to staff (monthly)
  const comms = await db.commission.findMany({ include: { sale: true } });
  for (const c of comms) if (c.sale.saleDate < addDays(today, -30)) await db.commission.update({ where: { id: c.id }, data: { paid: true, paidOn: addMonthsClamped(c.sale.saleDate, 1, 5) } });

  // ── Owner's money: opening balances, drawings, cash deposits, budgets, monthly bills, day closes ──
  await seedOwnerMoney(owner, accountant, cat);

  // ── Leads / CRM ──
  const leadStatuses = ["NEW", "NEW", "CONTACTED", "CONTACTED", "TEST_DRIVE", "NEGOTIATION", "LOST", "NEW"] as const;
  for (let i = 0; i < 34; i++) {
    const status = pick(leadStatuses);
    const created = addDays(today, -int(0, 45));
    const lead = await db.lead.create({
      data: {
        name: `${pick(FIRST)} ${pick(LAST)}`, phone: phone(), city: pick(["Gwalior", "Morar", "Dabra", "Bhind", "Datia"]), modelId: pick(models).id,
        type: pick(["ENQUIRY", "TEST_DRIVE", "TEST_DRIVE", "CALLBACK"]), source: pick(["WEBSITE", "WEBSITE", "WALK_IN", "PHONE", "WHATSAPP", "REFERRAL", "SOCIAL"]),
        status, assignedToId: pick([staff1, staff2, manager]).id, createdAt: created,
        nextFollowUp: status === "LOST" ? null : addDays(today, int(-3, 6)),
        preferredDate: chance(0.4) ? addDays(today, int(0, 7)) : null, lostReason: status === "LOST" ? pick(["Bought petrol scooter", "Price too high", "Waiting for new model"]) : null,
        message: chance(0.5) ? pick(["Need EMI details", "Want to test ride on Sunday", "Is exchange of old petrol scooter possible?", "Price for 2 units for delivery business"]) : null,
      },
    });
    if (status !== "NEW") await db.leadActivity.create({ data: { leadId: lead.id, note: pick(["Called, interested, will visit this week", "Sent brochure and EMI chart on WhatsApp", "Test ride done, liked Volta Pro", "Comparing with other brands"]), author: pick([staff1, staff2]).name, createdAt: addDays(created, 1) } });
  }

  // ── Service records with battery health ──
  const sales = await db.sale.findMany({ include: { unit: true } });
  for (const sale of sales) {
    const ageDays = (today.getTime() - sale.saleDate.getTime()) / 86400000;
    const visits = Math.floor(ageDays / 120);
    for (let v = 1; v <= visits; v++) {
      const date = addDays(sale.saleDate, v * 120 + int(-10, 10));
      if (date > today) break;
      await db.serviceRecord.create({
        data: {
          unitId: sale.unitId, customerId: sale.customerId, type: v <= 3 ? "FREE" : pick(["PAID", "BATTERY_CHECK"]), status: "COMPLETED", serviceDate: date,
          odometerKm: v * int(1600, 3200), batteryHealthPct: Math.max(82, 100 - v * int(1, 3)), complaint: pick([null, "Range dropped slightly", "Brake noise", "Display flicker"]),
          workDone: pick(["General service, brake adjustment, software update", "Battery diagnostics, cell balancing", "Brake pads replaced", "Connector cleaned, firmware updated"]),
          charge: v <= 3 ? "0" : String(pick([450, 650, 900])), nextServiceDate: addDays(date, 120),
        },
      });
    }
    if (visits === 0 && ageDays > 60) {
      await db.serviceRecord.create({ data: { unitId: sale.unitId, customerId: sale.customerId, type: "FREE", status: "SCHEDULED", serviceDate: addDays(today, int(-2, 10)), complaint: "First free service" } });
    }
  }

  // ── Attendance (last 30 days) ──
  for (const u of [manager, accountant, staff1, staff2]) {
    for (let k = 30; k >= 0; k--) {
      const d = addDays(today, -k);
      if (d.getUTCDay() === 0) continue;
      const status = chance(0.92) ? "PRESENT" : pick(["ABSENT", "HALF_DAY", "LEAVE"] as const);
      await db.attendance.create({ data: { userId: u.id, date: d, status, checkIn: status === "PRESENT" ? `09:${String(int(45, 59)).padStart(2, "0")}` : status === "HALF_DAY" ? "14:00" : null, checkOut: status === "PRESENT" ? `20:${String(int(0, 15)).padStart(2, "0")}` : null } });
    }
  }

  // ── A few quotations ──
  for (let q = 1; q <= 5; q++) {
    const md = pick(models);
    const total = D(md.def.price).plus(1299);
    await db.quotation.create({
      data: {
        number: `QT/2026-27/${String(q).padStart(4, "0")}`, name: `${pick(FIRST)} ${pick(LAST)}`, phone: phone(),
        items: [{ description: md.name, qty: "1", rate: String(md.def.price), gstRate: "5" }, { description: "ISI-marked helmet", qty: "1", rate: "1299", gstRate: "18" }],
        subtotal: total.div(1.06).toFixed(2), gstTotal: total.minus(total.div(1.06)).toFixed(2), total: total.toFixed(2), validUntil: addDays(today, 15 - q * 4), createdAt: addDays(today, -q * 3),
      },
    });
  }
  await db.counter.upsert({ where: { key: "quotation:2026-27" }, update: { value: 5 }, create: { key: "quotation:2026-27", value: 5 } });

  // Insurance-renewal and other reminders are generated by the scheduler: run it once now.
  const { runReminders } = await import("@/lib/server/services/reminders");
  const r = await runReminders(today, { deliver: false });
  console.log(`  reminders created: ${r.created}`);

  const counts = await Promise.all([db.invoice.count(), db.emiPlan.count(), db.payment.count(), db.transaction.count(), db.vehicleUnit.count({ where: { status: "IN_STOCK" } }), db.customer.count(), db.lead.count()]);
  console.log(`Done. invoices=${counts[0]} emiPlans=${counts[1]} payments=${counts[2]} ledger=${counts[3]} inStock=${counts[4]} customers=${counts[5]} leads=${counts[6]}`);
  console.log("Demo logins (password Demo@12345): owner@bohre.demo, manager@bohre.demo, accounts@bohre.demo, staff@bohre.demo");
  void owner;
}

main().then(() => db.$disconnect()).catch(async (e) => { console.error(e); await db.$disconnect(); process.exit(1); });

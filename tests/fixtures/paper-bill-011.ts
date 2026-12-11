// The shop's handwritten bill no. 011 (photo: tests/e2e/fixtures/paper-bill-011.jpg), written out the way the AI
// reader returns it: raw strings, day-first dates, Hindi words kept. Used by unit, integration and E2E tests.
import type { PaperBill } from "@/lib/core/paper-bill";

export const paperBill011Raw: PaperBill = {
  billNo: "011",
  billDate: "16/10/26",
  customerName: "निरेन्द्र सिंह सिकरवार",
  customerNameEnglish: "Narendra Singh Sikarwar",
  phone: "62617 68125",
  address: "तकुआ वाली गोपाल पुरा मुरैना",
  city: "Morena",
  model: "Activa model",
  color: "Silver",
  chassisNo: "YYK 202507053577",
  motorNo: "YYK202507053614",
  batteryNo: "L/N-12HS2512010001",
  batterySpec: "60V/32Ah",
  controllerNo: "326009263581",
  chargerNo: "Lithium",
  rate: "61,750",
  gstRate: "5%",
  gstAmount: "3250",
  total: "65000",
  payments: [{ amount: "10000/-", date: "13/11/26", mode: "BANK_TRANSFER", note: "बैंक ट्रांसफर (office BR)" }],
  amountPaid: "40000/-",
  balanceDue: "25000/-",
  remarks: "जो किश्तों में माह की 10 तारीख को देय होगी।",
  remarksEnglish: "The balance is payable in instalments on the 10th of each month.",
  uncertain: ["customerName", "address", "batteryNo"],
};

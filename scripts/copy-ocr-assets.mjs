// Self-hosts the Tesseract OCR worker, WASM core and English language data under /public/ocr,
// so on-device OCR has no third-party CDN dependency (and the CSP can stay 'self').
import { cp, mkdir } from "node:fs/promises";
import { existsSync } from "node:fs";

const out = "public/ocr";
await mkdir(`${out}/core`, { recursive: true });
await cp("node_modules/tesseract.js/dist/worker.min.js", `${out}/worker.min.js`);
await cp("node_modules/tesseract.js/dist/tesseract.min.js", `${out}/tesseract.min.js`);
for (const f of ["tesseract-core-lstm.wasm.js", "tesseract-core-simd-lstm.wasm.js", "tesseract-core-relaxedsimd-lstm.wasm.js"]) {
  await cp(`node_modules/tesseract.js-core/${f}`, `${out}/core/${f}`);
}
const lang = "node_modules/@tesseract.js-data/eng/4.0.0_best_int/eng.traineddata.gz";
if (!existsSync(lang)) throw new Error("Missing @tesseract.js-data/eng — run npm install");
await cp(lang, `${out}/eng.traineddata.gz`);
console.log("OCR assets copied to public/ocr");

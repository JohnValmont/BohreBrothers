import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  // Override default ignores of eslint-config-next.
  globalIgnores([
    // Default ignores of eslint-config-next:
    ".next/**",
    "out/**",
    "build/**",
    "next-env.d.ts",
    // Vendored, minified OCR runtime copied from node_modules at install time
    "public/ocr/**",
    "playwright-report/**",
    "test-results/**",
  ]),
  {
    rules: {
      // Downloads come from route handlers (/api/export, /api/backup); those need plain <a>, not client navigation.
      "@next/next/no-html-link-for-pages": "off",
    },
  },
]);

export default eslintConfig;

import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

// Vercel builds every route, and the Hobby plan rejects the whole deployment if any function asks for more than 300 s.
const files = (dir: string): string[] =>
  readdirSync(dir).flatMap((f) => {
    const p = join(dir, f);
    return statSync(p).isDirectory() ? files(p) : /\.(ts|tsx)$/.test(f) ? [p] : [];
  });

describe("Vercel function limits", () => {
  it("no route sets maxDuration above 300 seconds", () => {
    const over = files(join(process.cwd(), "src", "app"))
      .map((f) => [f, /export const maxDuration\s*=\s*(\d+)/.exec(readFileSync(f, "utf8"))?.[1]] as const)
      .filter(([, v]) => v !== undefined && Number(v) > 300);
    expect(over).toEqual([]);
  });
});

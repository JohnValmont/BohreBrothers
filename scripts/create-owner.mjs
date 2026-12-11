#!/usr/bin/env node
/**
 * Creates (or resets) an Owner account for a fresh install.
 *   OWNER_PASSWORD='a-long-password-1' node scripts/create-owner.mjs you@example.com "Your Name"
 * (npm run create-owner -- ... does the same.) Plain JavaScript with only the app's runtime packages, so it also
 * runs inside the production Docker image, e.g. from the Render service's Shell tab.
 * The password is read from the environment so it does not land in shell history as an argument.
 */
import { hash } from "@node-rs/argon2";
import { PrismaClient } from "@prisma/client";

try { process.loadEnvFile?.(".env"); } catch { /* env comes from the host */ }

const [email, ...nameParts] = process.argv.slice(2);
const name = nameParts.join(" ") || "Owner";
const pw = process.env.OWNER_PASSWORD ?? "";
if (!email || !/^[^@\s]+@[^@\s]+$/.test(email)) {
  console.error('Usage: OWNER_PASSWORD=... node scripts/create-owner.mjs you@example.com "Your Name"');
  process.exit(1);
}
if (pw.length < 10 || !/[A-Za-z]/.test(pw) || !/\d/.test(pw)) {
  console.error("OWNER_PASSWORD must be at least 10 characters with a letter and a digit.");
  process.exit(1);
}
const db = new PrismaClient();
try {
  // Same argon2id parameters as src/lib/server/auth.ts (OWASP: 19 MiB, 2 iterations).
  const passwordHash = await hash(pw, { memoryCost: 19456, timeCost: 2, parallelism: 1 });
  const u = await db.user.upsert({
    where: { email: email.toLowerCase() },
    update: { passwordHash, role: "OWNER", active: true },
    create: { email: email.toLowerCase(), name, role: "OWNER", passwordHash },
  });
  await db.session.deleteMany({ where: { userId: u.id } });
  console.log(`Owner ready: ${u.email}`);
} catch (e) {
  console.error(e instanceof Error ? e.message : e);
  process.exitCode = 1;
} finally {
  await db.$disconnect();
}

/**
 * Creates (or resets) an Owner account for a fresh install.
 *   OWNER_PASSWORD='a-long-password-1' npm run create-owner -- you@example.com "Your Name"
 * The password is read from the environment so it does not land in shell history as an argument.
 */
import { db } from "../src/lib/server/db";
import { hashPassword } from "../src/lib/server/auth";

try { process.loadEnvFile?.(".env"); } catch { /* env comes from the container */ }

async function main() {
  const [email, ...nameParts] = process.argv.slice(2);
  const name = nameParts.join(" ") || "Owner";
  const pw = process.env.OWNER_PASSWORD ?? "";
  if (!email || !/^[^@\s]+@[^@\s]+$/.test(email)) throw new Error("Usage: OWNER_PASSWORD=... npm run create-owner -- you@example.com \"Your Name\"");
  if (pw.length < 10 || !/[A-Za-z]/.test(pw) || !/\d/.test(pw)) throw new Error("OWNER_PASSWORD must be at least 10 characters with a letter and a digit.");
  const passwordHash = await hashPassword(pw);
  const u = await db.user.upsert({ where: { email: email.toLowerCase() }, update: { passwordHash, role: "OWNER", active: true }, create: { email: email.toLowerCase(), name, role: "OWNER", passwordHash } });
  await db.session.deleteMany({ where: { userId: u.id } });
  console.log(`Owner ready: ${u.email}`);
}
main().then(() => process.exit(0), (e) => { console.error(e instanceof Error ? e.message : e); process.exit(1); });

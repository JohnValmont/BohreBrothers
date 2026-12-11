/**
 * Background scheduler. Run alongside the web app: `npm run worker` (Docker: the `worker` service).
 *  - 08:30 IST daily: EMI / follow-up / service / insurance reminders (idempotent)
 *  - 02:15 IST daily: database + uploads backup via scripts/backup.sh, when BACKUP_DIR is set
 * Times are evaluated in Asia/Kolkata regardless of the server's own time zone.
 */
import { spawn } from "node:child_process";
import path from "node:path";
import cron from "node-cron";

try { process.loadEnvFile?.(".env"); } catch { /* env comes from the container */ }

const TZ = "Asia/Kolkata";
const log = (...a: unknown[]) => console.log(new Date().toLocaleString("en-IN", { timeZone: TZ }), "[worker]", ...a);

async function reminders() {
  const { runReminders } = await import("../src/lib/server/services/reminders");
  try {
    const r = await runReminders();
    log(`reminders: ${r.created} new of ${r.considered} considered`);
  } catch (e) {
    log("reminders failed:", e);
  }
}

function backup() {
  if (!process.env.BACKUP_DIR) return log("backup skipped: BACKUP_DIR not set");
  return new Promise<void>((resolve) => {
    const p = spawn("bash", [path.join(__dirname, "backup.sh")], { stdio: "inherit", env: process.env });
    p.on("exit", (code) => { log(`backup finished with code ${code}`); resolve(); });
    p.on("error", (e) => { log("backup could not start:", e.message); resolve(); });
  });
}

const once = process.argv[2];
if (once === "reminders") reminders().then(() => process.exit(0));
else if (once === "backup") Promise.resolve(backup()).then(() => process.exit(0));
else {
  cron.schedule(process.env.REMINDER_CRON ?? "30 8 * * *", reminders, { timezone: TZ, name: "reminders" });
  cron.schedule(process.env.BACKUP_CRON ?? "15 2 * * *", backup, { timezone: TZ, name: "backup" });
  log(`scheduled reminders (${process.env.REMINDER_CRON ?? "30 8 * * *"}) and backup (${process.env.BACKUP_CRON ?? "15 2 * * *"}) in ${TZ}`);
  if (process.env.RUN_ON_START === "1") void reminders();
}

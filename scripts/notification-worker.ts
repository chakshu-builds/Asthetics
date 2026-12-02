/**
 * Standalone transactional notification outbox worker.
 *
 * Usage:
 *   npx tsx scripts/notification-worker.ts           (one-shot drain, ideal for cron)
 *   npx tsx scripts/notification-worker.ts --loop    (continuous polling every 10s)
 */
import { existsSync, readFileSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { db } from "../src/lib/db";
import { processNotificationOutbox } from "../src/lib/notifications/outbox";

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

function loadEnv() {
  const envPath = join(__dirname, "../.env");
  if (!existsSync(envPath)) return;
  const content = readFileSync(envPath, "utf-8");
  for (const line of content.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const eq = trimmed.indexOf("=");
    if (eq === -1) continue;
    const key = trimmed.slice(0, eq).trim();
    const val = trimmed.slice(eq + 1).trim().replace(/^"|"$/g, "");
    if (!process.env[key]) process.env[key] = val;
  }
}

async function runOnce() {
  const result = await processNotificationOutbox({ batchSize: 25 });
  console.log(
    `[notification-worker] claimed=${result.claimed} sent=${result.sent} failed=${result.failed} cancelled=${result.cancelled}`
  );
}

async function main() {
  loadEnv();
  const loop = process.argv.includes("--loop");

  if (!loop) {
    await runOnce();
    await db.$disconnect();
    return;
  }

  console.log("[notification-worker] started in continuous loop mode (10s interval)");
  while (true) {
    try {
      await runOnce();
    } catch (err) {
      console.error("[notification-worker] batch error:", err instanceof Error ? err.message : "unknown");
    }
    await new Promise((r) => setTimeout(r, 10_000));
  }
}

main().catch(async (err) => {
  console.error("[notification-worker] fatal:", err);
  await db.$disconnect();
  process.exit(1);
});

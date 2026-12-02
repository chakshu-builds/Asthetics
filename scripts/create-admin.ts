/**
 * Secure initial administrator / staff bootstrap script.
 * Reads credentials from environment variables or CLI flags — never hardcoded.
 *
 * Usage:
 *   npx tsx scripts/create-admin.ts --email admin@example.com --name "Director" --password "..." --role ADMIN
 *   or via ADMIN_EMAIL / ADMIN_PASSWORD / ADMIN_NAME / ADMIN_ROLE env vars.
 */
import { PrismaClient, AdminRole } from "@prisma/client";
import { PrismaPg } from "@prisma/adapter-pg";
import { Pool } from "pg";
import { existsSync, readFileSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { hashPassword } from "../src/lib/auth/password";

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
    if (!process.env[key]) {
      process.env[key] = val;
    }
  }
}

function getArg(flag: string): string | undefined {
  const idx = process.argv.indexOf(flag);
  return idx !== -1 ? process.argv[idx + 1] : undefined;
}

async function main() {
  loadEnv();
  const databaseUrl = process.env.DATABASE_URL;
  if (!databaseUrl) {
    throw new Error("DATABASE_URL must be set.");
  }

  const email = (getArg("--email") ?? process.env.ADMIN_EMAIL)?.trim().toLowerCase();
  const name = (getArg("--name") ?? process.env.ADMIN_NAME)?.trim() || "Administrator";
  const password = getArg("--password") ?? process.env.ADMIN_PASSWORD;
  const roleRaw = (getArg("--role") ?? process.env.ADMIN_ROLE ?? "ADMIN").toUpperCase();
  const role: AdminRole = roleRaw === "STAFF" ? "STAFF" : "ADMIN";

  if (!email || !email.includes("@")) {
    throw new Error("Provide a valid --email or ADMIN_EMAIL.");
  }
  if (!password || password.length < 10) {
    throw new Error("Provide a --password or ADMIN_PASSWORD with at least 10 characters.");
  }

  const pool = new Pool({ connectionString: databaseUrl });
  const adapter = new PrismaPg(pool);
  const db = new PrismaClient({ adapter });

  try {
    const passwordHash = hashPassword(password);
    const user = await db.adminUser.upsert({
      where: { email },
      create: {
        email,
        name,
        passwordHash,
        role,
        isActive: true,
      },
      update: {
        name,
        passwordHash,
        role,
        isActive: true,
      },
      select: { id: true, email: true, name: true, role: true },
    });

    console.log(`Admin user ready: ${user.email} (${user.role})`);
  } finally {
    await db.$disconnect();
    await pool.end();
  }
}

main().catch((err) => {
  console.error("Failed to create admin user:", err.message);
  process.exit(1);
});

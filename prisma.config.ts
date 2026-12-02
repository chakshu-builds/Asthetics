import { readFileSync, existsSync } from "node:fs";
import { resolve } from "node:path";
import { defineConfig } from "prisma/config";
import { normalizePgSslMode } from "./src/lib/config/pgUrl";

function loadEnvDatabaseUrl(): string | undefined {
  if (process.env.DIRECT_URL) return process.env.DIRECT_URL;
  if (process.env.DATABASE_URL) return process.env.DATABASE_URL;
  const envPath = resolve(process.cwd(), ".env");
  if (!existsSync(envPath)) return undefined;
  const content = readFileSync(envPath, "utf-8");
  let fallbackUrl: string | undefined;
  for (const line of content.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const directMatch = trimmed.match(/^DIRECT_URL\s*=\s*"?([^"\r\n]+)"?$/);
    if (directMatch) return directMatch[1];
    const dbMatch = trimmed.match(/^DATABASE_URL\s*=\s*"?([^"\r\n]+)"?$/);
    if (dbMatch) fallbackUrl = dbMatch[1];
  }
  return fallbackUrl;
}

const databaseUrl = loadEnvDatabaseUrl();

export default defineConfig({
  schema: "prisma/schema.prisma",
  migrations: {
    path: "prisma/migrations",
    seed: "tsx prisma/seed.ts",
  },
  datasource: {
    url: normalizePgSslMode(
      databaseUrl ?? "postgresql://asthetics:asthetics@localhost:5432/asthetics_db"
    ),
  },
});

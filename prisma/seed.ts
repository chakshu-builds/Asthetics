/**
 * Prisma seed script for THE ASTHETICS database.
 *
 * Sources seat_coordinates.json (36 tables × 4 seats = 144 seats).
 * Coordinates are stored raw (Blender Z-up). The Three.js Y-up conversion
 * (x, y, z) → (x, z, -y) is performed at render time in the frontend.
 *
 * Run: npx prisma db seed
 */
import { PrismaClient, SeatZone } from "@prisma/client";
import { PrismaPg } from "@prisma/adapter-pg";
import { Pool } from "pg";
import { existsSync, readFileSync } from "fs";
import { join, dirname } from "path";
import { fileURLToPath } from "url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

function resolveDatabaseUrl(): string {
  if (process.env.DATABASE_URL) return process.env.DATABASE_URL;
  const envPath = join(__dirname, "../.env");
  if (existsSync(envPath)) {
    const content = readFileSync(envPath, "utf-8");
    for (const line of content.split(/\r?\n/)) {
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith("#")) continue;
      const match = trimmed.match(/^DATABASE_URL\s*=\s*"?([^"\r\n]+)"?$/);
      if (match) return match[1];
    }
  }
  throw new Error("DATABASE_URL is required to run prisma/seed.ts");
}

const pool = new Pool({ connectionString: resolveDatabaseUrl() });
const adapter = new PrismaPg(pool);
const db = new PrismaClient({
  adapter,
  log: ["warn", "error"],
});

// ─── Types matching seat_coordinates.json ─────────────────────────────────────

interface RawSeat {
  tableId: number;
  seatId: string; // "T01-S01"
  zone: string;   // "Window" | "Dining" | "Terrace" | "Sunset"
  position: [number, number, number];
  lookAt: [number, number, number];
}

interface SeatCoordinates {
  units: string;
  coordinates: string;
  tableCount: number;
  seats: RawSeat[];
}

// ─── Zone metadata ─────────────────────────────────────────────────────────────

const ZONE_META: Record<
  SeatZone,
  { displayName: string; description: string; sortOrder: number }
> = {
  Window: {
    displayName: "Window",
    description: "Panoramic coastal views with natural light. Tables 1–8.",
    sortOrder: 1,
  },
  Dining: {
    displayName: "Main Dining",
    description: "The heart of the restaurant. Tables 9–18.",
    sortOrder: 2,
  },
  Terrace: {
    displayName: "Terrace",
    description: "Open-air dining overlooking the gardens. Tables 19–24.",
    sortOrder: 3,
  },
  Sunset: {
    displayName: "Sunset Lounge",
    description: "Golden hour seating with westward aspect. Tables 25–36.",
    sortOrder: 4,
  },
};

// ─── Operating hours ───────────────────────────────────────────────────────────

// 0 = Sunday, 1 = Monday … 6 = Saturday
// Open Tuesday–Sunday 18:00–23:00. Closed Monday.
const OPERATING_HOURS = [
  { dayOfWeek: 0, openTime: "18:00", closeTime: "23:00", isClosed: false }, // Sun
  { dayOfWeek: 1, openTime: "18:00", closeTime: "23:00", isClosed: true  }, // Mon — CLOSED
  { dayOfWeek: 2, openTime: "18:00", closeTime: "23:00", isClosed: false }, // Tue
  { dayOfWeek: 3, openTime: "18:00", closeTime: "23:00", isClosed: false }, // Wed
  { dayOfWeek: 4, openTime: "18:00", closeTime: "23:00", isClosed: false }, // Thu
  { dayOfWeek: 5, openTime: "18:00", closeTime: "23:00", isClosed: false }, // Fri
  { dayOfWeek: 6, openTime: "18:00", closeTime: "23:00", isClosed: false }, // Sat
];

// ─── Main ─────────────────────────────────────────────────────────────────────

async function main() {
  console.log("🌱 Starting seed…");

  // Load seat coordinates
  const dataPath = join(__dirname, "../public/seat_coordinates.json");
  const raw: SeatCoordinates = JSON.parse(readFileSync(dataPath, "utf-8"));
  const { seats } = raw;

  if (seats.length !== 144) {
    throw new Error(`Expected 144 seats, got ${seats.length}`);
  }

  console.log(`   Loaded ${seats.length} seats across ${raw.tableCount} tables`);

  // ── 1. Dining zones ────────────────────────────────────────────────────────
  console.log("   Upserting 4 dining zones…");
  const zoneRecords = await Promise.all(
    (Object.entries(ZONE_META) as [SeatZone, (typeof ZONE_META)[SeatZone]][]).map(
      ([slug, meta]) =>
        db.diningZone.upsert({
          where: { slug },
          create: { slug, ...meta },
          update: { ...meta },
        })
    )
  );

  const zoneBySlug = Object.fromEntries(
    zoneRecords.map((z) => [z.slug, z.id])
  ) as Record<SeatZone, number>;

  // ── 2. Build table map (tableId → first seat's zone & lookAt position) ────
  const tableMap = new Map<
    number,
    { zone: SeatZone; lookAt: [number, number, number] }
  >();

  for (const seat of seats) {
    if (!tableMap.has(seat.tableId)) {
      tableMap.set(seat.tableId, {
        zone: seat.zone as SeatZone,
        lookAt: seat.lookAt,
      });
    }
  }

  // ── 3. Tables ──────────────────────────────────────────────────────────────
  console.log("   Upserting 36 tables…");
  for (const [tableId, { zone, lookAt }] of tableMap) {
    const displayNumber = `T${String(tableId).padStart(2, "0")}`;
    const zoneId = zoneBySlug[zone];
    await db.table.upsert({
      where: { id: tableId },
      create: {
        id: tableId,
        displayNumber,
        capacity: 4,
        isActive: true,
        zoneId,
        positionX: lookAt[0],
        positionY: lookAt[1],
        positionZ: lookAt[2],
      },
      update: {
        displayNumber,
        capacity: 4,
        isActive: true,
        zoneId,
        positionX: lookAt[0],
        positionY: lookAt[1],
        positionZ: lookAt[2],
      },
    });
  }

  // ── 4. Seats ───────────────────────────────────────────────────────────────
  console.log("   Upserting 144 seats…");
  for (const seat of seats) {
    // Derive sortOrder from seatId suffix: "T01-S03" → 3
    const sortMatch = seat.seatId.match(/-S(\d+)$/);
    const sortOrder = sortMatch ? parseInt(sortMatch[1], 10) : 0;

    await db.seat.upsert({
      where: { seatCode: seat.seatId },
      create: {
        seatCode: seat.seatId,
        sortOrder,
        tableId: seat.tableId,
        positionX: seat.position[0],
        positionY: seat.position[1],
        positionZ: seat.position[2],
        lookAtX: seat.lookAt[0],
        lookAtY: seat.lookAt[1],
        lookAtZ: seat.lookAt[2],
      },
      update: {
        sortOrder,
        tableId: seat.tableId,
        positionX: seat.position[0],
        positionY: seat.position[1],
        positionZ: seat.position[2],
        lookAtX: seat.lookAt[0],
        lookAtY: seat.lookAt[1],
        lookAtZ: seat.lookAt[2],
      },
    });
  }

  // ── 5. Operating hours ─────────────────────────────────────────────────────
  console.log("   Upserting 7 operating hour records…");
  for (const oh of OPERATING_HOURS) {
    await db.operatingHours.upsert({
      where: { dayOfWeek: oh.dayOfWeek },
      create: oh,
      update: oh,
    });
  }

  // ── 6. Verification ────────────────────────────────────────────────────────
  const [tableCount, seatCount, zoneCount, ohCount] = await Promise.all([
    db.table.count(),
    db.seat.count(),
    db.diningZone.count(),
    db.operatingHours.count(),
  ]);

  console.log("\n✅ Seed complete:");
  console.log(`   Zones:            ${zoneCount} (expected 4)`);
  console.log(`   Tables:           ${tableCount} (expected 36)`);
  console.log(`   Seats:            ${seatCount} (expected 144)`);
  console.log(`   Operating hours:  ${ohCount} (expected 7)`);

  if (tableCount !== 36 || seatCount !== 144 || zoneCount !== 4 || ohCount !== 7) {
    throw new Error("Seed verification failed — counts do not match expectations");
  }
}

main()
  .catch((err) => {
    console.error("❌ Seed failed:", err);
    process.exit(1);
  })
  .finally(async () => {
    await db.$disconnect();
    await pool.end();
  });

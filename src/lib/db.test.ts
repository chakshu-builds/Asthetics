import { describe, it, expect, afterAll } from "vitest";
import { db } from "./db";
import {
  SeatZoneSchema,
  TableIdSchema,
  SeatCodeSchema,
  TableQuerySchema,
  SeatQuerySchema,
  TableIdParamSchema,
} from "./schemas/dining";

describe("Database connectivity & seeded restaurant metadata", () => {
  afterAll(async () => {
    await db.$disconnect();
  });

  it("connects to PostgreSQL and executes a raw query", async () => {
    const result = await db.$queryRaw<Array<{ ok: number }>>`SELECT 1 AS ok`;
    expect(result).toEqual([{ ok: 1 }]);
  });

  it("contains exactly 4 dining zones, 36 tables, 144 seats, and 7 operating hours", async () => {
    const [zoneCount, tableCount, seatCount, hoursCount] = await Promise.all([
      db.diningZone.count(),
      db.table.count(),
      db.seat.count(),
      db.operatingHours.count(),
    ]);

    expect(zoneCount).toBe(4);
    expect(tableCount).toBe(36);
    expect(seatCount).toBe(144);
    expect(hoursCount).toBe(7);
  });

  it("maps every table (1-36) to 4 seats and valid zone counts", async () => {
    const zones = await db.diningZone.findMany({
      include: { _count: { select: { tables: true } } },
    });

    const countBySlug = Object.fromEntries(
      zones.map((z) => [z.slug, z._count.tables])
    );

    expect(countBySlug).toEqual({
      Window: 8,
      Dining: 10,
      Terrace: 6,
      Sunset: 12,
    });

    const tables = await db.table.findMany({
      include: { _count: { select: { seats: true } } },
    });

    expect(tables).toHaveLength(36);
    for (const table of tables) {
      expect(table.capacity).toBe(4);
      expect(table._count.seats).toBe(4);
    }
  });
});

describe("Zod dining validation schemas", () => {
  it("validates SeatZone enum values", () => {
    expect(SeatZoneSchema.parse("Window")).toBe("Window");
    expect(SeatZoneSchema.parse("Sunset")).toBe("Sunset");
    expect(() => SeatZoneSchema.parse("Invalid")).toThrow();
  });

  it("validates tableId bounds (1..36)", () => {
    expect(TableIdSchema.parse("1")).toBe(1);
    expect(TableIdSchema.parse("36")).toBe(36);
    expect(() => TableIdSchema.parse("0")).toThrow();
    expect(() => TableIdSchema.parse("37")).toThrow();
    expect(() => TableIdSchema.parse("abc")).toThrow();
  });

  it("validates seatCode format T##-S##", () => {
    expect(SeatCodeSchema.parse("T01-S01")).toBe("T01-S01");
    expect(SeatCodeSchema.parse("T36-S04")).toBe("T36-S04");
    expect(() => SeatCodeSchema.parse("T1-S1")).toThrow();
  });

  it("parses query parameter schemas", () => {
    expect(TableQuerySchema.parse({ zone: "Terrace", active: "true" })).toEqual({
      zone: "Terrace",
      active: true,
    });
    expect(SeatQuerySchema.parse({ tableId: "12" })).toEqual({ tableId: 12 });
    expect(TableIdParamSchema.parse({ id: "5" })).toEqual({ id: 5 });
  });
});

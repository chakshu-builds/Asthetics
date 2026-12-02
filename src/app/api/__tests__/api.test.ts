import { describe, it, expect, afterAll } from "vitest";
import { NextRequest } from "next/server";
import { db } from "@/lib/db";
import { GET as getHealth } from "@/app/api/health/route";
import { GET as getZones } from "@/app/api/zones/route";
import { GET as getTables } from "@/app/api/tables/route";
import { GET as getTableById } from "@/app/api/tables/[id]/route";
import { GET as getSeats } from "@/app/api/seats/route";

describe("Dining API Route Handlers", () => {
  afterAll(async () => {
    await db.$disconnect();
  });

  it("GET /api/health returns connected status and expected counts", async () => {
    const res = await getHealth();
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.status).toBe("ok");
    expect(body.database).toBe("connected");
    expect(body.counts).toEqual({ zones: 4, tables: 36, seats: 144 });
  });

  it("GET /api/zones returns 4 ordered dining zones", async () => {
    const res = await getZones();
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.count).toBe(4);
    expect(body.data.map((z: { slug: string }) => z.slug)).toEqual([
      "Window",
      "Dining",
      "Terrace",
      "Sunset",
    ]);
  });

  it("GET /api/tables returns all 36 tables and filters by zone", async () => {
    const allRes = await getTables(new NextRequest("http://localhost:3000/api/tables"));
    expect(allRes.status).toBe(200);
    const allBody = await allRes.json();
    expect(allBody.count).toBe(36);

    const windowRes = await getTables(
      new NextRequest("http://localhost:3000/api/tables?zone=Window")
    );
    expect(windowRes.status).toBe(200);
    const windowBody = await windowRes.json();
    expect(windowBody.count).toBe(8);

    const invalidRes = await getTables(
      new NextRequest("http://localhost:3000/api/tables?zone=Patio")
    );
    expect(invalidRes.status).toBe(400);
    const invalidBody = await invalidRes.json();
    expect(invalidBody.code).toBe("VALIDATION_ERROR");
  });

  it("GET /api/tables/[id] returns single table with 4 seats or 400 on invalid ID", async () => {
    const res = await getTableById(
      new NextRequest("http://localhost:3000/api/tables/5"),
      { params: Promise.resolve({ id: "5" }) }
    );
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.data.id).toBe(5);
    expect(body.data.displayNumber).toBe("T05");
    expect(body.data.seats).toHaveLength(4);

    const badRes = await getTableById(
      new NextRequest("http://localhost:3000/api/tables/99"),
      { params: Promise.resolve({ id: "99" }) }
    );
    expect(badRes.status).toBe(400);
  });

  it("GET /api/seats returns 144 seats and filters by tableId", async () => {
    const allRes = await getSeats(new NextRequest("http://localhost:3000/api/seats"));
    expect(allRes.status).toBe(200);
    const allBody = await allRes.json();
    expect(allBody.count).toBe(144);

    const t12Res = await getSeats(
      new NextRequest("http://localhost:3000/api/seats?tableId=12")
    );
    expect(t12Res.status).toBe(200);
    const t12Body = await t12Res.json();
    expect(t12Body.count).toBe(4);
    expect(t12Body.data[0].seatCode).toBe("T12-S01");
  });
});

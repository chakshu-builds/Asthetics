import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { TableQuerySchema, buildError } from "@/lib/schemas/dining";
import type { SeatZone } from "@prisma/client";

export const dynamic = "force-dynamic";

/**
 * GET /api/tables
 * Returns all tables, optionally filtered by zone.
 *
 * Query params:
 *   ?zone=Window|Dining|Terrace|Sunset
 *   ?active=true|false   (default: only active)
 */
export async function GET(req: NextRequest) {
  const parsed = TableQuerySchema.safeParse(
    Object.fromEntries(req.nextUrl.searchParams)
  );

  if (!parsed.success) {
    return NextResponse.json(
      buildError("Invalid query parameters", "VALIDATION_ERROR", parsed.error.flatten()),
      { status: 400 }
    );
  }

  const { zone, active } = parsed.data;

  try {
    const tables = await db.table.findMany({
      where: {
        ...(zone ? { zone: { slug: zone as SeatZone } } : {}),
        ...(active !== undefined ? { isActive: active } : { isActive: true }),
      },
      orderBy: { id: "asc" },
      include: {
        zone: {
          select: { slug: true, displayName: true },
        },
        _count: {
          select: { seats: true },
        },
      },
    });

    const data = tables.map((t) => ({
      id: t.id,
      displayNumber: t.displayNumber,
      capacity: t.capacity,
      isActive: t.isActive,
      zone: t.zone.slug,
      zoneName: t.zone.displayName,
      seatCount: t._count.seats,
      position: t.positionX !== null
        ? { x: t.positionX, y: t.positionY, z: t.positionZ }
        : null,
    }));

    return NextResponse.json({ data, count: data.length });
  } catch (err) {
    console.error("[/api/tables]", err);
    return NextResponse.json(
      buildError("Failed to retrieve tables", "TABLES_FETCH_ERROR"),
      { status: 500 }
    );
  }
}

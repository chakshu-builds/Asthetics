import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { SeatQuerySchema, buildError } from "@/lib/schemas/dining";

export const dynamic = "force-dynamic";

/**
 * GET /api/seats
 * Returns seats, optionally filtered by tableId.
 *
 * Query params:
 *   ?tableId=1-36
 */
export async function GET(req: NextRequest) {
  const parsed = SeatQuerySchema.safeParse(
    Object.fromEntries(req.nextUrl.searchParams)
  );

  if (!parsed.success) {
    return NextResponse.json(
      buildError("Invalid query parameters", "VALIDATION_ERROR", parsed.error.flatten()),
      { status: 400 }
    );
  }

  const { tableId } = parsed.data;

  try {
    const seats = await db.seat.findMany({
      where: tableId ? { tableId } : undefined,
      orderBy: [{ tableId: "asc" }, { sortOrder: "asc" }],
      include: {
        table: {
          select: {
            displayNumber: true,
            zone: { select: { slug: true } },
          },
        },
      },
    });

    const data = seats.map((s) => ({
      id: s.id,
      seatCode: s.seatCode,
      sortOrder: s.sortOrder,
      tableId: s.tableId,
      tableNumber: s.table.displayNumber,
      zone: s.table.zone.slug,
      position: { x: s.positionX, y: s.positionY, z: s.positionZ },
      lookAt: { x: s.lookAtX, y: s.lookAtY, z: s.lookAtZ },
    }));

    return NextResponse.json({ data, count: data.length });
  } catch (err) {
    console.error("[/api/seats]", err);
    return NextResponse.json(
      buildError("Failed to retrieve seats", "SEATS_FETCH_ERROR"),
      { status: 500 }
    );
  }
}

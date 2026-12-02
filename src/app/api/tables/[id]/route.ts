import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { TableIdParamSchema, buildError } from "@/lib/schemas/dining";

export const dynamic = "force-dynamic";

/**
 * GET /api/tables/[id]
 * Returns a single table with its full seat list.
 */
export async function GET(
  _req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id: rawId } = await params;
  const parsed = TableIdParamSchema.safeParse({ id: rawId });

  if (!parsed.success) {
    return NextResponse.json(
      buildError("Invalid table ID", "VALIDATION_ERROR", parsed.error.flatten()),
      { status: 400 }
    );
  }

  const { id } = parsed.data;

  try {
    const table = await db.table.findUnique({
      where: { id },
      include: {
        zone: {
          select: { slug: true, displayName: true, description: true },
        },
        seats: {
          orderBy: { sortOrder: "asc" },
          select: {
            id: true,
            seatCode: true,
            sortOrder: true,
            positionX: true,
            positionY: true,
            positionZ: true,
            lookAtX: true,
            lookAtY: true,
            lookAtZ: true,
          },
        },
      },
    });

    if (!table) {
      return NextResponse.json(
        buildError(`Table ${id} not found`, "TABLE_NOT_FOUND"),
        { status: 404 }
      );
    }

    return NextResponse.json({
      data: {
        id: table.id,
        displayNumber: table.displayNumber,
        capacity: table.capacity,
        isActive: table.isActive,
        zone: table.zone.slug,
        zoneName: table.zone.displayName,
        zoneDescription: table.zone.description,
        position: table.positionX !== null
          ? { x: table.positionX, y: table.positionY, z: table.positionZ }
          : null,
        seats: table.seats.map((s) => ({
          id: s.id,
          seatCode: s.seatCode,
          sortOrder: s.sortOrder,
          position: { x: s.positionX, y: s.positionY, z: s.positionZ },
          lookAt: { x: s.lookAtX, y: s.lookAtY, z: s.lookAtZ },
        })),
      },
    });
  } catch (err) {
    console.error(`[/api/tables/${id}]`, err);
    return NextResponse.json(
      buildError("Failed to retrieve table", "TABLE_FETCH_ERROR"),
      { status: 500 }
    );
  }
}

import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { buildError } from "@/lib/schemas/dining";

export const dynamic = "force-dynamic";

/**
 * GET /api/zones
 * Returns all dining zones with table counts.
 *
 * Query params: (none in Phase 1)
 */
export async function GET() {
  try {
    const zones = await db.diningZone.findMany({
      orderBy: { sortOrder: "asc" },
      include: {
        _count: {
          select: { tables: true },
        },
      },
    });

    const data = zones.map((z) => ({
      id: z.id,
      slug: z.slug,
      displayName: z.displayName,
      description: z.description,
      sortOrder: z.sortOrder,
      tableCount: z._count.tables,
    }));

    return NextResponse.json({ data, count: data.length });
  } catch (err) {
    console.error("[/api/zones]", err);
    return NextResponse.json(
      buildError("Failed to retrieve dining zones", "ZONES_FETCH_ERROR"),
      { status: 500 }
    );
  }
}

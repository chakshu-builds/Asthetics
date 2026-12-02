import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { buildError } from "@/lib/schemas/dining";

export const dynamic = "force-dynamic";

/**
 * GET /api/health
 * Returns database connectivity status and basic counts.
 * Used for infrastructure health checks.
 */
export async function GET() {
  try {
    const [tableCount, seatCount, zoneCount] = await Promise.all([
      db.table.count(),
      db.seat.count(),
      db.diningZone.count(),
    ]);

    return NextResponse.json({
      status: "ok",
      database: "connected",
      counts: {
        zones: zoneCount,
        tables: tableCount,
        seats: seatCount,
      },
      timestamp: new Date().toISOString(),
    });
  } catch {
    console.error("[/api/health] database connectivity check failed");
    return NextResponse.json(
      buildError("Database connection failed", "DB_CONNECTION_ERROR"),
      { status: 503 }
    );
  }
}

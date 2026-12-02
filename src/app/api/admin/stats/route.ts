import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireAdminSession } from "@/lib/auth/session";
import { handleAdminApiError } from "@/lib/auth/http";
import {
  formatZonedDate,
  getLiveRestaurantConfig,
  zonedDateTimeToUtc,
} from "@/lib/config/restaurant";
import {
  getAvailability,
  OCCUPYING_RESERVATION_STATUSES,
} from "@/lib/reservations/availability";
import { IsoDateSchema, Time24hSchema } from "@/lib/schemas/reservation";
import { buildError } from "@/lib/schemas/dining";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  try {
    await requireAdminSession(req);
    const config = await getLiveRestaurantConfig();

    const rawDate = req.nextUrl.searchParams.get("date");
    const rawTime = req.nextUrl.searchParams.get("time");

    const targetDate = rawDate
      ? IsoDateSchema.parse(rawDate)
      : formatZonedDate(new Date(), config.timezone);
    const targetTime = rawTime ? Time24hSchema.parse(rawTime) : "19:00";

    const dayStartUtc = zonedDateTimeToUtc(targetDate, "00:00", config.timezone);
    const dayEndUtc = new Date(dayStartUtc.getTime() + 86_400_000);
    const now = new Date();

    // 7-day trend window centered on targetDate (-3 .. +3 days)
    const trendStartUtc = new Date(dayStartUtc.getTime() - 3 * 86_400_000);
    const trendEndUtc = new Date(dayStartUtc.getTime() + 4 * 86_400_000);

    const [dayReservations, upcomingCount, trendReservations, availability, zones] =
      await Promise.all([
        db.reservation.findMany({
          where: {
            startsAt: { gte: dayStartUtc, lt: dayEndUtc },
          },
          include: {
            table: { select: { zone: { select: { slug: true, displayName: true } } } },
          },
        }),
        db.reservation.count({
          where: {
            status: { in: [...OCCUPYING_RESERVATION_STATUSES] },
            startsAt: { gte: now },
          },
        }),
        db.reservation.findMany({
          where: {
            startsAt: { gte: trendStartUtc, lt: trendEndUtc },
          },
          select: { startsAt: true, status: true, guestCount: true },
        }),
        getAvailability({
          date: targetDate,
          time: targetTime,
          guests: 2,
          skipLeadTimeCheck: true,
        }),
        db.diningZone.findMany({
          orderBy: { sortOrder: "asc" },
          include: { _count: { select: { tables: true } } },
        }),
      ]);

    const activeDayReservations = dayReservations.filter((r) =>
      (OCCUPYING_RESERVATION_STATUSES as readonly string[]).includes(r.status) ||
      r.status === "COMPLETED"
    );
    const cancelledDayCount = dayReservations.filter(
      (r) => r.status === "CANCELLED"
    ).length;
    const expectedGuests = activeDayReservations.reduce(
      (sum, r) => sum + r.guestCount,
      0
    );

    // Trend by date (7 days)
    const trendMap = new Map<
      string,
      { date: string; reservations: number; guests: number; cancelled: number }
    >();
    for (let i = -3; i <= 3; i++) {
      const d = formatZonedDate(
        new Date(dayStartUtc.getTime() + i * 86_400_000 + 12 * 3600_000),
        config.timezone
      );
      trendMap.set(d, { date: d, reservations: 0, guests: 0, cancelled: 0 });
    }
    for (const r of trendReservations) {
      const d = formatZonedDate(r.startsAt, config.timezone);
      const bucket = trendMap.get(d);
      if (!bucket) continue;
      if (r.status === "CANCELLED") {
        bucket.cancelled += 1;
      } else {
        bucket.reservations += 1;
        bucket.guests += r.guestCount;
      }
    }

    // Occupancy by dining zone for the selected slot
    const occupancyByZone = zones.map((z) => {
      const zoneTables = availability.tables.filter((t) => t.zone === z.slug);
      const reservedCount = zoneTables.filter((t) => t.status === "reserved").length;
      const availableCount = zoneTables.filter((t) => t.status === "available").length;
      const totalTables = z._count.tables;
      return {
        zone: z.slug,
        displayName: z.displayName,
        totalTables,
        reservedTables: reservedCount,
        availableTables: availableCount,
        occupancyPercent:
          totalTables > 0 ? Math.round((reservedCount / totalTables) * 100) : 0,
      };
    });

    return NextResponse.json({
      data: {
        date: targetDate,
        time: targetTime,
        timezone: config.timezone,
        todayReservations: activeDayReservations.length,
        expectedGuests,
        upcomingBookings: upcomingCount,
        cancelledReservations: cancelledDayCount,
        slotSummary: availability.summary,
        restaurantOpen: availability.restaurantOpen,
        trendsByDate: Array.from(trendMap.values()),
        occupancyByZone,
      },
    });
  } catch (err) {
    if (err instanceof Error && err.name === "ZodError") {
      return NextResponse.json(
        buildError("Invalid date or time filter.", "VALIDATION_ERROR"),
        { status: 400 }
      );
    }
    return handleAdminApiError(err, "/api/admin/stats");
  }
}

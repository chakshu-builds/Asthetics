import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireAdminSession } from "@/lib/auth/session";
import { handleAdminApiError } from "@/lib/auth/http";
import {
  formatZonedDate,
  formatZonedTime,
  getLiveRestaurantConfig,
} from "@/lib/config/restaurant";
import {
  evaluateScheduleWindow,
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

    const date = rawDate
      ? IsoDateSchema.parse(rawDate)
      : formatZonedDate(new Date(), config.timezone);
    const time = rawTime ? Time24hSchema.parse(rawTime) : "19:00";

    const schedule = await evaluateScheduleWindow(date, time, new Date(), {
      skipLeadTimeCheck: true,
    });

    const tables = await db.table.findMany({
      orderBy: { id: "asc" },
      include: {
        zone: { select: { slug: true, displayName: true } },
        availabilityRules: {
          orderBy: { dayOfWeek: "asc" },
        },
        seats: {
          orderBy: { sortOrder: "asc" },
          take: 1,
          select: { lookAtX: true, lookAtY: true, lookAtZ: true },
        },
        reservations: {
          where: {
            status: { in: [...OCCUPYING_RESERVATION_STATUSES] },
            startsAt: { lt: schedule.endsAt },
            endsAt: { gt: schedule.startsAt },
          },
          include: {
            customer: {
              select: { firstName: true, lastName: true, email: true, phone: true },
            },
          },
          take: 1,
        },
      },
    });

    const data = tables.map((t) => {
      const blockingRule = t.availabilityRules.find(
        (r) => r.isBlocked && (r.dayOfWeek === schedule.dayOfWeek || r.dayOfWeek === -1)
      );
      const activeRes = t.reservations[0] ?? null;

      let status: "available" | "reserved" | "blocked" | "inactive" = "available";
      if (!t.isActive) status = "inactive";
      else if (blockingRule) status = "blocked";
      else if (activeRes) status = "reserved";

      return {
        id: t.id,
        displayNumber: t.displayNumber,
        zone: t.zone.slug,
        zoneName: t.zone.displayName,
        capacity: t.capacity,
        isActive: t.isActive,
        status,
        blockingRule: blockingRule
          ? { dayOfWeek: blockingRule.dayOfWeek, notes: blockingRule.notes }
          : null,
        allRules: t.availabilityRules,
        lookAt: t.seats[0]
          ? [t.seats[0].lookAtX, t.seats[0].lookAtY, t.seats[0].lookAtZ]
          : [0, 0, 0],
        activeReservation: activeRes
          ? {
              id: activeRes.id,
              bookingReference: activeRes.bookingReference,
              status: activeRes.status,
              source: activeRes.source,
              guests: activeRes.guestCount,
              time: formatZonedTime(activeRes.startsAt, config.timezone),
              customerName: activeRes.customer
                ? [activeRes.customer.firstName, activeRes.customer.lastName]
                    .filter(Boolean)
                    .join(" ")
                : "Guest",
              customerPhone: activeRes.customer?.phone ?? null,
            }
          : null,
      };
    });

    return NextResponse.json({
      data: {
        date,
        time,
        dayOfWeek: schedule.dayOfWeek,
        restaurantOpen: schedule.valid,
        reason: schedule.reason,
        tables: data,
      },
    });
  } catch (err) {
    if (err instanceof Error && err.name === "ZodError") {
      return NextResponse.json(
        buildError("Invalid date or time.", "VALIDATION_ERROR"),
        { status: 400 }
      );
    }
    return handleAdminApiError(err, "/api/admin/tables GET");
  }
}

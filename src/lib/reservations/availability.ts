import { db } from "@/lib/db";
import {
  getLiveRestaurantConfig,
  getZonedDayOfWeek,
  parseTimeToMinutes,
  zonedDateTimeToUtc,
} from "@/lib/config/restaurant";
import type { SeatZone } from "@prisma/client";

export const OCCUPYING_RESERVATION_STATUSES = [
  "PENDING",
  "CONFIRMED",
  "SEATED",
] as const;

export type TableAvailabilityState =
  | "available"
  | "reserved"
  | "unavailable";

export interface TableAvailabilityItem {
  tableId: number;
  displayNumber: string;
  zone: SeatZone;
  zoneName: string;
  capacity: number;
  status: TableAvailabilityState;
  reason: string | null;
}

export interface AvailabilityResult {
  restaurantOpen: boolean;
  reason: string | null;
  operatingHours: {
    dayOfWeek: number;
    openTime: string;
    closeTime: string;
    isClosed: boolean;
  } | null;
  slot: {
    date: string;
    time: string;
    timezone: string;
    durationMinutes: number;
    startsAt: string;
    endsAt: string;
  };
  guests: number;
  summary: {
    total: number;
    available: number;
    reserved: number;
    unavailable: number;
  };
  tables: TableAvailabilityItem[];
}

export interface ScheduleCheckResult {
  valid: boolean;
  reason: string | null;
  code: string | null;
  startsAt: Date;
  endsAt: Date;
  dayOfWeek: number;
  timezone: string;
  durationMinutes: number;
  operatingHours: {
    dayOfWeek: number;
    openTime: string;
    closeTime: string;
    isClosed: boolean;
  } | null;
}

/**
 * Validates requested date/time against live restaurant settings, timezone,
 * lead-time, max-advance, special holidays, and weekly operating hours.
 */
export async function evaluateScheduleWindow(
  date: string,
  time: string,
  now: Date = new Date(),
  options: { skipLeadTimeCheck?: boolean } = {}
): Promise<ScheduleCheckResult> {
  const config = await getLiveRestaurantConfig();
  const startsAt = zonedDateTimeToUtc(date, time, config.timezone);
  const endsAt = new Date(startsAt.getTime() + config.durationMinutes * 60_000);
  const dayOfWeek = getZonedDayOfWeek(date, config.timezone);

  if (!options.skipLeadTimeCheck) {
    const minAllowedMs = now.getTime() + config.minLeadMinutes * 60_000;
    if (startsAt.getTime() < minAllowedMs) {
      return {
        valid: false,
        reason: `Reservations must be made at least ${config.minLeadMinutes} minutes in advance.`,
        code: "PAST_OR_TOO_SOON",
        startsAt,
        endsAt,
        dayOfWeek,
        timezone: config.timezone,
        durationMinutes: config.durationMinutes,
        operatingHours: null,
      };
    }

    const maxAllowedMs = now.getTime() + config.maxAdvanceDays * 86_400_000;
    if (startsAt.getTime() > maxAllowedMs) {
      return {
        valid: false,
        reason: `Reservations can be booked up to ${config.maxAdvanceDays} days in advance.`,
        code: "TOO_FAR_IN_ADVANCE",
        startsAt,
        endsAt,
        dayOfWeek,
        timezone: config.timezone,
        durationMinutes: config.durationMinutes,
        operatingHours: null,
      };
    }
  }

  // Check special holiday override before weekly operating hours
  const holiday = await db.specialHoliday.findUnique({ where: { date } });
  if (holiday) {
    if (holiday.isClosed) {
      return {
        valid: false,
        reason: `The restaurant is closed for ${holiday.name}.`,
        code: "CLOSED_ON_HOLIDAY",
        startsAt,
        endsAt,
        dayOfWeek,
        timezone: config.timezone,
        durationMinutes: config.durationMinutes,
        operatingHours: {
          dayOfWeek,
          openTime: holiday.openTime ?? "00:00",
          closeTime: holiday.closeTime ?? "00:00",
          isClosed: true,
        },
      };
    }

    if (holiday.openTime && holiday.closeTime) {
      const startMins = parseTimeToMinutes(time);
      const endMins = startMins + config.durationMinutes;
      const openMins = parseTimeToMinutes(holiday.openTime);
      const closeMins = parseTimeToMinutes(holiday.closeTime);

      if (startMins < openMins || endMins > closeMins) {
        return {
          valid: false,
          reason: `Holiday hours for ${holiday.name} are ${holiday.openTime}–${holiday.closeTime} (${config.timezone}).`,
          code: "OUTSIDE_OPERATING_HOURS",
          startsAt,
          endsAt,
          dayOfWeek,
          timezone: config.timezone,
          durationMinutes: config.durationMinutes,
          operatingHours: {
            dayOfWeek,
            openTime: holiday.openTime,
            closeTime: holiday.closeTime,
            isClosed: false,
          },
        };
      }

      return {
        valid: true,
        reason: null,
        code: null,
        startsAt,
        endsAt,
        dayOfWeek,
        timezone: config.timezone,
        durationMinutes: config.durationMinutes,
        operatingHours: {
          dayOfWeek,
          openTime: holiday.openTime,
          closeTime: holiday.closeTime,
          isClosed: false,
        },
      };
    }
  }

  const hours = await db.operatingHours.findUnique({
    where: { dayOfWeek },
  });

  if (!hours || hours.isClosed) {
    return {
      valid: false,
      reason: "The restaurant is closed on the selected day.",
      code: "CLOSED_ON_DAY",
      startsAt,
      endsAt,
      dayOfWeek,
      timezone: config.timezone,
      durationMinutes: config.durationMinutes,
      operatingHours: hours
        ? {
            dayOfWeek: hours.dayOfWeek,
            openTime: hours.openTime,
            closeTime: hours.closeTime,
            isClosed: hours.isClosed,
          }
        : null,
    };
  }

  const startMins = parseTimeToMinutes(time);
  const endMins = startMins + config.durationMinutes;
  const openMins = parseTimeToMinutes(hours.openTime);
  const closeMins = parseTimeToMinutes(hours.closeTime);

  if (startMins < openMins || endMins > closeMins) {
    return {
      valid: false,
      reason: `Reservations on this day must fit within operating hours (${hours.openTime}–${hours.closeTime} ${config.timezone}).`,
      code: "OUTSIDE_OPERATING_HOURS",
      startsAt,
      endsAt,
      dayOfWeek,
      timezone: config.timezone,
      durationMinutes: config.durationMinutes,
      operatingHours: {
        dayOfWeek: hours.dayOfWeek,
        openTime: hours.openTime,
        closeTime: hours.closeTime,
        isClosed: hours.isClosed,
      },
    };
  }

  return {
    valid: true,
    reason: null,
    code: null,
    startsAt,
    endsAt,
    dayOfWeek,
    timezone: config.timezone,
    durationMinutes: config.durationMinutes,
    operatingHours: {
      dayOfWeek: hours.dayOfWeek,
      openTime: hours.openTime,
      closeTime: hours.closeTime,
      isClosed: hours.isClosed,
    },
  };
}

/**
 * Computes live availability for all restaurant tables (optionally filtered by zone).
 * Never exposes customer details or reservation records.
 */
export async function getAvailability(params: {
  date: string;
  time: string;
  guests: number;
  zone?: SeatZone;
  now?: Date;
  skipLeadTimeCheck?: boolean;
}): Promise<AvailabilityResult> {
  const schedule = await evaluateScheduleWindow(
    params.date,
    params.time,
    params.now,
    { skipLeadTimeCheck: params.skipLeadTimeCheck }
  );

  const tables = await db.table.findMany({
    where: params.zone ? { zone: { slug: params.zone } } : undefined,
    orderBy: { id: "asc" },
    include: {
      zone: { select: { slug: true, displayName: true } },
      availabilityRules: {
        where: {
          dayOfWeek: { in: [schedule.dayOfWeek, -1] },
          isBlocked: true,
        },
        select: { id: true, notes: true },
      },
      reservations: schedule.valid
        ? {
            where: {
              status: { in: [...OCCUPYING_RESERVATION_STATUSES] },
              startsAt: { lt: schedule.endsAt },
              endsAt: { gt: schedule.startsAt },
            },
            select: { id: true },
            take: 1,
          }
        : false,
    },
  });

  const items: TableAvailabilityItem[] = tables.map((t) => {
    if (!schedule.valid) {
      return {
        tableId: t.id,
        displayNumber: t.displayNumber,
        zone: t.zone.slug,
        zoneName: t.zone.displayName,
        capacity: t.capacity,
        status: "unavailable",
        reason: schedule.reason,
      };
    }

    if (!t.isActive) {
      return {
        tableId: t.id,
        displayNumber: t.displayNumber,
        zone: t.zone.slug,
        zoneName: t.zone.displayName,
        capacity: t.capacity,
        status: "unavailable",
        reason: "Table is currently inactive.",
      };
    }

    if (t.availabilityRules.length > 0) {
      return {
        tableId: t.id,
        displayNumber: t.displayNumber,
        zone: t.zone.slug,
        zoneName: t.zone.displayName,
        capacity: t.capacity,
        status: "unavailable",
        reason: t.availabilityRules[0].notes || "Table is blocked for this day.",
      };
    }

    if (params.guests > t.capacity) {
      return {
        tableId: t.id,
        displayNumber: t.displayNumber,
        zone: t.zone.slug,
        zoneName: t.zone.displayName,
        capacity: t.capacity,
        status: "unavailable",
        reason: `Maximum capacity is ${t.capacity} guests.`,
      };
    }

    const hasConflict = Array.isArray(t.reservations) && t.reservations.length > 0;
    if (hasConflict) {
      return {
        tableId: t.id,
        displayNumber: t.displayNumber,
        zone: t.zone.slug,
        zoneName: t.zone.displayName,
        capacity: t.capacity,
        status: "reserved",
        reason: "Already reserved for this time window.",
      };
    }

    return {
      tableId: t.id,
      displayNumber: t.displayNumber,
      zone: t.zone.slug,
      zoneName: t.zone.displayName,
      capacity: t.capacity,
      status: "available",
      reason: null,
    };
  });

  const available = items.filter((i) => i.status === "available").length;
  const reserved = items.filter((i) => i.status === "reserved").length;
  const unavailable = items.filter((i) => i.status === "unavailable").length;

  return {
    restaurantOpen: schedule.valid,
    reason: schedule.reason,
    operatingHours: schedule.operatingHours,
    slot: {
      date: params.date,
      time: params.time,
      timezone: schedule.timezone,
      durationMinutes: schedule.durationMinutes,
      startsAt: schedule.startsAt.toISOString(),
      endsAt: schedule.endsAt.toISOString(),
    },
    guests: params.guests,
    summary: {
      total: items.length,
      available,
      reserved,
      unavailable,
    },
    tables: items,
  };
}

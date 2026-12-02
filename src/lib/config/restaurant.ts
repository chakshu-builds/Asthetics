/**
 * Explicit restaurant scheduling, duration, and timezone configuration.
 * All reservation timestamps are converted from RESTAURANT_TIMEZONE to UTC
 * before persistence in PostgreSQL.
 */
import { db } from "@/lib/db";

export interface RestaurantConfig {
  timezone: string;
  durationMinutes: number;
  slotIntervalMinutes: number;
  minLeadMinutes: number;
  maxAdvanceDays: number;
}

function parsePositiveInt(raw: string | undefined, fallback: number): number {
  if (!raw) return fallback;
  const parsed = Number.parseInt(raw, 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
}

export function getRestaurantConfig(): RestaurantConfig {
  const timezone = process.env.RESTAURANT_TIMEZONE?.trim() || "Asia/Kolkata";
  // Validate IANA timezone
  try {
    Intl.DateTimeFormat(undefined, { timeZone: timezone });
  } catch {
    throw new Error(`Invalid RESTAURANT_TIMEZONE: "${timezone}"`);
  }

  return {
    timezone,
    durationMinutes: parsePositiveInt(process.env.RESERVATION_DURATION_MINUTES, 120),
    slotIntervalMinutes: parsePositiveInt(process.env.RESERVATION_SLOT_INTERVAL_MINUTES, 30),
    minLeadMinutes: parsePositiveInt(process.env.RESERVATION_MIN_LEAD_MINUTES, 15),
    maxAdvanceDays: parsePositiveInt(process.env.RESERVATION_MAX_ADVANCE_DAYS, 60),
  };
}

/**
 * Loads live restaurant scheduling settings from PostgreSQL (persisted via Admin Config),
 * falling back to environment defaults if the singleton row is absent.
 */
export async function getLiveRestaurantConfig(): Promise<RestaurantConfig> {
  const fallback = getRestaurantConfig();
  try {
    const row = await db.restaurantSettings.findUnique({ where: { id: 1 } });
    if (!row) return fallback;
    return {
      timezone: row.timezone || fallback.timezone,
      durationMinutes: row.durationMinutes,
      slotIntervalMinutes: row.slotIntervalMinutes,
      minLeadMinutes: row.minLeadMinutes,
      maxAdvanceDays: row.maxAdvanceDays,
    };
  } catch {
    return fallback;
  }
}

/**
 * Extracts wall-clock parts for a UTC Date in the given IANA timezone.
 */
function getZonedParts(date: Date, timeZone: string) {
  const fmt = new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hourCycle: "h23",
  });
  const parts = fmt.formatToParts(date);
  const map: Record<string, number> = {};
  for (const p of parts) {
    if (p.type !== "literal") {
      map[p.type] = Number.parseInt(p.value, 10);
    }
  }
  return {
    year: map.year,
    month: map.month,
    day: map.day,
    hour: map.hour === 24 ? 0 : map.hour,
    minute: map.minute,
    second: map.second,
  };
}

/**
 * Converts a local date ("YYYY-MM-DD") and time ("HH:mm") in `timeZone`
 * into an exact UTC Date using iterative offset refinement (handles DST).
 */
export function zonedDateTimeToUtc(
  dateStr: string,
  timeStr: string,
  timeZone: string
): Date {
  const dateMatch = dateStr.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  const timeMatch = timeStr.match(/^(\d{2}):(\d{2})$/);
  if (!dateMatch || !timeMatch) {
    throw new Error("Invalid date or time format");
  }

  const year = Number.parseInt(dateMatch[1], 10);
  const month = Number.parseInt(dateMatch[2], 10);
  const day = Number.parseInt(dateMatch[3], 10);
  const hour = Number.parseInt(timeMatch[1], 10);
  const minute = Number.parseInt(timeMatch[2], 10);

  // Verify calendar date didn't overflow (e.g. Feb 30)
  const check = new Date(Date.UTC(year, month - 1, day, hour, minute, 0, 0));
  if (
    check.getUTCFullYear() !== year ||
    check.getUTCMonth() !== month - 1 ||
    check.getUTCDate() !== day ||
    hour > 23 ||
    minute > 59
  ) {
    throw new Error(`Invalid calendar date/time: ${dateStr} ${timeStr}`);
  }

  const targetAsUtcMs = Date.UTC(year, month - 1, day, hour, minute, 0, 0);
  let guessMs = targetAsUtcMs;

  // Two iterations converge for any timezone including half-hour & DST zones
  for (let i = 0; i < 2; i++) {
    const zoned = getZonedParts(new Date(guessMs), timeZone);
    const zonedAsUtcMs = Date.UTC(
      zoned.year,
      zoned.month - 1,
      zoned.day,
      zoned.hour,
      zoned.minute,
      zoned.second,
      0
    );
    const diffMs = targetAsUtcMs - zonedAsUtcMs;
    guessMs += diffMs;
  }

  return new Date(guessMs);
}

/**
 * Returns dayOfWeek (0 = Sunday .. 6 = Saturday) for "YYYY-MM-DD" in `timeZone`.
 */
export function getZonedDayOfWeek(dateStr: string, timeZone: string): number {
  // Noon local time avoids any midnight DST edge
  const noonUtc = zonedDateTimeToUtc(dateStr, "12:00", timeZone);
  const weekday = new Intl.DateTimeFormat("en-US", {
    timeZone,
    weekday: "short",
  }).format(noonUtc);
  const map: Record<string, number> = {
    Sun: 0,
    Mon: 1,
    Tue: 2,
    Wed: 3,
    Thu: 4,
    Fri: 5,
    Sat: 6,
  };
  return map[weekday] ?? 0;
}

/**
 * Parses "HH:mm" into total minutes from midnight (0..1439).
 */
export function parseTimeToMinutes(timeStr: string): number {
  const match = timeStr.match(/^(\d{2}):(\d{2})$/);
  if (!match) throw new Error(`Invalid time string: ${timeStr}`);
  return Number.parseInt(match[1], 10) * 60 + Number.parseInt(match[2], 10);
}

/**
 * Formats a UTC Date as "YYYY-MM-DD" in `timeZone`.
 */
export function formatZonedDate(utcDate: Date, timeZone: string): string {
  const p = getZonedParts(utcDate, timeZone);
  return `${String(p.year).padStart(4, "0")}-${String(p.month).padStart(2, "0")}-${String(p.day).padStart(2, "0")}`;
}

/**
 * Formats a UTC Date as "HH:mm" in `timeZone`.
 */
export function formatZonedTime(utcDate: Date, timeZone: string): string {
  const p = getZonedParts(utcDate, timeZone);
  return `${String(p.hour).padStart(2, "0")}:${String(p.minute).padStart(2, "0")}`;
}

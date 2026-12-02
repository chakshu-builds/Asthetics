import { db } from "@/lib/db";
import {
  formatZonedDate,
  formatZonedTime,
  getLiveRestaurantConfig,
} from "@/lib/config/restaurant";
import {
  evaluateScheduleWindow,
  OCCUPYING_RESERVATION_STATUSES,
} from "./availability";
import {
  generateBookingReference,
  generateCancellationToken,
  verifyCancellationToken,
} from "./tokens";
import {
  cancelPendingReminders,
  enqueueBookingCreatedNotifications,
  enqueueCancellationNotifications,
  enqueueRescheduledNotifications,
} from "@/lib/notifications/outbox";
import type {
  ReservationSource,
  ReservationStatus,
  SeatZone,
} from "@prisma/client";

// ─── Domain Errors ────────────────────────────────────────────────────────────

export class ReservationError extends Error {
  constructor(
    message: string,
    public readonly code: string,
    public readonly statusCode: number
  ) {
    super(message);
    this.name = "ReservationError";
  }
}

// ─── Public DTOs ──────────────────────────────────────────────────────────────

export interface ReservationConfirmation {
  idempotentReplay: boolean;
  id?: string;
  bookingReference: string;
  status: ReservationStatus;
  source: ReservationSource;
  tableId: number;
  tableNumber: string;
  zone: SeatZone;
  zoneName: string;
  seatCodePreference: string | null;
  guests: number;
  date: string;
  time: string;
  timezone: string;
  durationMinutes: number;
  startsAt: string;
  endsAt: string;
  /** Returned ONLY once on initial creation; never persisted in plaintext or returned on replay/lookup */
  cancellationToken?: string;
  createdAt: string;
  cancelledAt: string | null;
  cancellationReason?: string | null;
}

export interface CreateReservationInput {
  tableId: number;
  seatCode?: string;
  date: string;
  time: string;
  guests: number;
  firstName: string;
  lastName: string;
  email: string;
  phone?: string;
  specialRequests?: string;
  internalNotes?: string;
  source?: ReservationSource;
  idempotencyKey?: string;
  now?: Date;
  skipLeadTimeCheck?: boolean;
}

function isPgExclusionViolation(err: unknown): boolean {
  if (!err || typeof err !== "object") return false;
  const e = err as {
    code?: string;
    message?: string;
    cause?: { code?: string; message?: string };
    meta?: { driverAdapterError?: { cause?: { code?: string; originalCode?: string } } };
  };
  const msg = `${e.message ?? ""} ${e.cause?.message ?? ""}`;
  if (
    e.code === "23P01" ||
    e.cause?.code === "23P01" ||
    e.meta?.driverAdapterError?.cause?.code === "23P01" ||
    e.meta?.driverAdapterError?.cause?.originalCode === "23P01"
  ) {
    return true;
  }
  return (
    msg.includes("reservations_no_overlapping_active_table_excl") ||
    msg.includes("conflicting key value violates exclusion constraint") ||
    msg.includes("23P01")
  );
}

function isUniqueViolation(err: unknown, fieldHint: string): boolean {
  if (!err || typeof err !== "object") return false;
  const e = err as { code?: string; message?: string; meta?: { target?: string[] } };
  if (e.code === "P2002") {
    return !e.meta?.target || e.meta.target.some((t) => t.includes(fieldHint));
  }
  return Boolean(e.message?.includes(fieldHint) && e.message?.includes("unique"));
}

function formatConfirmation(
  record: {
    id?: string;
    bookingReference: string;
    status: ReservationStatus;
    source: ReservationSource;
    tableId: number;
    seatCodePreference: string | null;
    guestCount: number;
    startsAt: Date;
    endsAt: Date;
    createdAt: Date;
    cancelledAt: Date | null;
    cancellationReason?: string | null;
    table: {
      displayNumber: string;
      zone: { slug: SeatZone; displayName: string };
    };
  },
  timezone: string,
  options: { idempotentReplay: boolean; cancellationToken?: string; includeId?: boolean }
): ReservationConfirmation {
  const durationMinutes = Math.round(
    (record.endsAt.getTime() - record.startsAt.getTime()) / 60_000
  );
  return {
    idempotentReplay: options.idempotentReplay,
    ...(options.includeId && record.id ? { id: record.id } : {}),
    bookingReference: record.bookingReference,
    status: record.status,
    source: record.source,
    tableId: record.tableId,
    tableNumber: record.table.displayNumber,
    zone: record.table.zone.slug,
    zoneName: record.table.zone.displayName,
    seatCodePreference: record.seatCodePreference,
    guests: record.guestCount,
    date: formatZonedDate(record.startsAt, timezone),
    time: formatZonedTime(record.startsAt, timezone),
    timezone,
    durationMinutes,
    startsAt: record.startsAt.toISOString(),
    endsAt: record.endsAt.toISOString(),
    ...(options.cancellationToken ? { cancellationToken: options.cancellationToken } : {}),
    createdAt: record.createdAt.toISOString(),
    cancelledAt: record.cancelledAt ? record.cancelledAt.toISOString() : null,
    ...(record.cancellationReason ? { cancellationReason: record.cancellationReason } : {}),
  };
}

/**
 * Creates a table reservation inside a PostgreSQL transaction protected by
 * a GiST exclusion constraint and hardened idempotency key verification.
 */
export async function createReservation(
  input: CreateReservationInput
): Promise<ReservationConfirmation> {
  const config = await getLiveRestaurantConfig();
  const normalizedEmail = input.email.trim().toLowerCase();

  // 1. Schedule & operating hours validation
  const schedule = await evaluateScheduleWindow(
    input.date,
    input.time,
    input.now,
    { skipLeadTimeCheck: input.skipLeadTimeCheck }
  );

  // 2. Hardened idempotency check (rejects mismatched table/time/email replay)
  if (input.idempotencyKey) {
    const existing = await db.reservation.findUnique({
      where: { idempotencyKey: input.idempotencyKey },
      include: {
        customer: { select: { email: true } },
        table: {
          select: {
            displayNumber: true,
            zone: { select: { slug: true, displayName: true } },
          },
        },
      },
    });
    if (existing) {
      if (
        existing.tableId !== input.tableId ||
        existing.startsAt.getTime() !== schedule.startsAt.getTime() ||
        existing.customer?.email !== normalizedEmail
      ) {
        throw new ReservationError(
          "Idempotency key has already been used for a different reservation request.",
          "IDEMPOTENCY_KEY_CONFLICT",
          409
        );
      }
      return formatConfirmation(existing, config.timezone, {
        idempotentReplay: true,
      });
    }
  }

  if (!schedule.valid) {
    throw new ReservationError(
      schedule.reason ?? "Selected time is unavailable for booking.",
      schedule.code ?? "INVALID_SCHEDULE",
      400
    );
  }

  const { rawToken, tokenHash } = generateCancellationToken();

  try {
    const created = await db.$transaction(async (tx) => {
      // 3. Verify table exists, is active, has capacity, and has no blocking rule
      const table = await tx.table.findUnique({
        where: { id: input.tableId },
        include: {
          zone: { select: { slug: true, displayName: true } },
          availabilityRules: {
            where: {
              dayOfWeek: { in: [schedule.dayOfWeek, -1] },
              isBlocked: true,
            },
            select: { notes: true },
          },
        },
      });

      if (!table) {
        throw new ReservationError(
          `Table ${input.tableId} does not exist.`,
          "TABLE_NOT_FOUND",
          404
        );
      }

      if (!table.isActive) {
        throw new ReservationError(
          `Table ${table.displayNumber} is currently unavailable.`,
          "TABLE_INACTIVE",
          409
        );
      }

      if (input.guests > table.capacity) {
        throw new ReservationError(
          `Table ${table.displayNumber} accommodates up to ${table.capacity} guests.`,
          "CAPACITY_EXCEEDED",
          400
        );
      }

      if (table.availabilityRules.length > 0) {
        throw new ReservationError(
          table.availabilityRules[0].notes ||
            `Table ${table.displayNumber} is unavailable on this day.`,
          "TABLE_BLOCKED",
          409
        );
      }

      // 4. Optional seat viewpoint validation
      let seatId: number | null = null;
      if (input.seatCode) {
        const seat = await tx.seat.findUnique({
          where: { seatCode: input.seatCode },
          select: { id: true, tableId: true },
        });
        if (!seat || seat.tableId !== table.id) {
          throw new ReservationError(
            `Seat ${input.seatCode} does not belong to Table ${table.displayNumber}.`,
            "INVALID_SEAT",
            400
          );
        }
        seatId = seat.id;
      }

      // 5. Application-level pre-check immediately before insert (GiST constraint enforces atomicity)
      const overlapping = await tx.reservation.findFirst({
        where: {
          tableId: table.id,
          status: { in: [...OCCUPYING_RESERVATION_STATUSES] },
          startsAt: { lt: schedule.endsAt },
          endsAt: { gt: schedule.startsAt },
        },
        select: { id: true },
      });

      if (overlapping) {
        throw new ReservationError(
          `Table ${table.displayNumber} is already reserved for the selected time window.`,
          "TABLE_ALREADY_RESERVED",
          409
        );
      }

      // 6. Upsert customer by normalized email
      const customer = await tx.customer.upsert({
        where: { email: normalizedEmail },
        create: {
          email: normalizedEmail,
          firstName: input.firstName.trim(),
          lastName: input.lastName.trim(),
          phone: input.phone?.trim() || null,
        },
        update: {
          firstName: input.firstName.trim(),
          lastName: input.lastName.trim(),
          ...(input.phone?.trim() ? { phone: input.phone.trim() } : {}),
        },
      });

      // 7. Insert reservation (PostgreSQL GiST exclusion constraint guards against races)
      const bookingReference = generateBookingReference();
      const reservation = await tx.reservation.create({
        data: {
          bookingReference,
          tableId: table.id,
          seatId,
          seatCodePreference: input.seatCode ?? null,
          customerId: customer.id,
          guestCount: input.guests,
          startsAt: schedule.startsAt,
          endsAt: schedule.endsAt,
          status: "CONFIRMED",
          source: input.source ?? "ONLINE",
          cancellationTokenHash: tokenHash,
          idempotencyKey: input.idempotencyKey ?? null,
          specialRequests: input.specialRequests?.trim() || null,
          internalNotes: input.internalNotes?.trim() || null,
        },
        include: {
          table: {
            select: {
              displayNumber: true,
              zone: { select: { slug: true, displayName: true } },
            },
          },
        },
      });

      await enqueueBookingCreatedNotifications(
        tx,
        {
          reservationId: reservation.id,
          bookingReference: reservation.bookingReference,
          guestName: `${input.firstName.trim()} ${input.lastName.trim()}`.trim(),
          guestEmail: normalizedEmail,
          tableNumber: reservation.table.displayNumber,
          zoneName: reservation.table.zone.displayName,
          date: formatZonedDate(reservation.startsAt, config.timezone),
          time: formatZonedTime(reservation.startsAt, config.timezone),
          timezone: config.timezone,
          durationMinutes: config.durationMinutes,
          guests: reservation.guestCount,
          seatCodePreference: reservation.seatCodePreference,
          startsAt: reservation.startsAt,
          endsAt: reservation.endsAt,
          source: reservation.source,
        },
        input.now ?? new Date()
      );

      return reservation;
    });

    return formatConfirmation(created, config.timezone, {
      idempotentReplay: false,
      cancellationToken: rawToken,
      includeId: input.source !== undefined && input.source !== "ONLINE",
    });
  } catch (err) {
    if (err instanceof ReservationError) {
      throw err;
    }

    if (isPgExclusionViolation(err)) {
      throw new ReservationError(
        "This table was just reserved by another guest for an overlapping time window.",
        "RESERVATION_CONFLICT",
        409
      );
    }

    // Handle concurrent idempotency race
    if (input.idempotencyKey && isUniqueViolation(err, "idempotencyKey")) {
      const existing = await db.reservation.findUnique({
        where: { idempotencyKey: input.idempotencyKey },
        include: {
          customer: { select: { email: true } },
          table: {
            select: {
              displayNumber: true,
              zone: { select: { slug: true, displayName: true } },
            },
          },
        },
      });
      if (existing) {
        if (
          existing.tableId !== input.tableId ||
          existing.startsAt.getTime() !== schedule.startsAt.getTime() ||
          existing.customer?.email !== normalizedEmail
        ) {
          throw new ReservationError(
            "Idempotency key has already been used for a different reservation request.",
            "IDEMPOTENCY_KEY_CONFLICT",
            409
          );
        }
        return formatConfirmation(existing, config.timezone, {
          idempotentReplay: true,
        });
      }
    }

    throw err;
  }
}

/**
 * Looks up a reservation only when BOTH bookingReference and raw cancellationToken match.
 */
const DUMMY_TOKEN_HASH =
  "0000000000000000000000000000000000000000000000000000000000000000";

export async function lookupReservation(params: {
  bookingReference: string;
  cancellationToken: string;
}): Promise<ReservationConfirmation> {
  const config = await getLiveRestaurantConfig();
  const record = await db.reservation.findUnique({
    where: { bookingReference: params.bookingReference.trim().toUpperCase() },
    include: {
      table: {
        select: {
          displayNumber: true,
          zone: { select: { slug: true, displayName: true } },
        },
      },
    },
  });

  const tokenOk = verifyCancellationToken(
    params.cancellationToken,
    record?.cancellationTokenHash ?? DUMMY_TOKEN_HASH
  );

  if (!record || !tokenOk) {
    throw new ReservationError(
      "Reservation not found or invalid cancellation token.",
      "UNAUTHORIZED_OR_NOT_FOUND",
      403
    );
  }

  return formatConfirmation(record, config.timezone, {
    idempotentReplay: false,
  });
}

/**
 * Cancels a reservation when BOTH bookingReference and raw cancellationToken match.
 */
export async function cancelReservation(params: {
  bookingReference: string;
  cancellationToken: string;
}): Promise<{ alreadyCancelled: boolean; reservation: ReservationConfirmation }> {
  const config = await getLiveRestaurantConfig();
  const record = await db.reservation.findUnique({
    where: { bookingReference: params.bookingReference.trim().toUpperCase() },
    include: {
      table: {
        select: {
          displayNumber: true,
          zone: { select: { slug: true, displayName: true } },
        },
      },
    },
  });

  const tokenOk = verifyCancellationToken(
    params.cancellationToken,
    record?.cancellationTokenHash ?? DUMMY_TOKEN_HASH
  );

  if (!record || !tokenOk) {
    throw new ReservationError(
      "Reservation not found or invalid cancellation token.",
      "UNAUTHORIZED_OR_NOT_FOUND",
      403
    );
  }

  if (record.status === "CANCELLED") {
    return {
      alreadyCancelled: true,
      reservation: formatConfirmation(record, config.timezone, {
        idempotentReplay: true,
      }),
    };
  }

  const updated = await db.$transaction(async (tx) => {
    const row = await tx.reservation.update({
      where: { id: record.id },
      data: {
        status: "CANCELLED",
        cancelledAt: new Date(),
      },
      include: {
        customer: { select: { firstName: true, lastName: true, email: true } },
        table: {
          select: {
            displayNumber: true,
            zone: { select: { slug: true, displayName: true } },
          },
        },
      },
    });

    if (row.customer?.email) {
      await enqueueCancellationNotifications(tx, {
        reservationId: row.id,
        bookingReference: row.bookingReference,
        guestName:
          [row.customer.firstName, row.customer.lastName].filter(Boolean).join(" ") ||
          "Guest",
        guestEmail: row.customer.email,
        tableNumber: row.table.displayNumber,
        zoneName: row.table.zone.displayName,
        date: formatZonedDate(row.startsAt, config.timezone),
        time: formatZonedTime(row.startsAt, config.timezone),
        timezone: config.timezone,
        durationMinutes: Math.round((row.endsAt.getTime() - row.startsAt.getTime()) / 60_000),
        guests: row.guestCount,
        seatCodePreference: row.seatCodePreference,
        startsAt: row.startsAt,
        endsAt: row.endsAt,
        cancellationReason: row.cancellationReason,
      });
    } else {
      await cancelPendingReminders(tx, row.id);
    }

    return row;
  });

  return {
    alreadyCancelled: false,
    reservation: formatConfirmation(updated, config.timezone, {
      idempotentReplay: false,
    }),
  };
}

/**
 * Atomically reschedules and/or reassigns a reservation's table inside a single
 * PostgreSQL transaction. If the new slot/table conflicts (GiST 23P01), the
 * transaction rolls back and the original reservation remains intact.
 */
export async function rescheduleReservation(params: {
  reservationId: string;
  tableId: number;
  date: string;
  time: string;
  guests: number;
  seatCode?: string | null;
  internalNotes?: string;
}): Promise<ReservationConfirmation> {
  const config = await getLiveRestaurantConfig();
  const schedule = await evaluateScheduleWindow(
    params.date,
    params.time,
    new Date(),
    { skipLeadTimeCheck: true }
  );

  if (!schedule.valid) {
    throw new ReservationError(
      schedule.reason ?? "Selected reschedule time is outside operating hours.",
      schedule.code ?? "INVALID_SCHEDULE",
      400
    );
  }

  try {
    const updated = await db.$transaction(async (tx) => {
      const existing = await tx.reservation.findUnique({
        where: { id: params.reservationId },
      });

      if (!existing) {
        throw new ReservationError("Reservation not found.", "NOT_FOUND", 404);
      }

      if (!OCCUPYING_RESERVATION_STATUSES.includes(existing.status as "PENDING" | "CONFIRMED" | "SEATED")) {
        throw new ReservationError(
          `Cannot reschedule a reservation with status ${existing.status}.`,
          "INVALID_STATUS_TRANSITION",
          409
        );
      }

      const table = await tx.table.findUnique({
        where: { id: params.tableId },
        include: {
          zone: { select: { slug: true, displayName: true } },
          availabilityRules: {
            where: {
              dayOfWeek: { in: [schedule.dayOfWeek, -1] },
              isBlocked: true,
            },
            select: { notes: true },
          },
        },
      });

      if (!table) {
        throw new ReservationError(
          `Table ${params.tableId} does not exist.`,
          "TABLE_NOT_FOUND",
          404
        );
      }
      if (!table.isActive) {
        throw new ReservationError(
          `Table ${table.displayNumber} is inactive.`,
          "TABLE_INACTIVE",
          409
        );
      }
      if (params.guests > table.capacity) {
        throw new ReservationError(
          `Table ${table.displayNumber} accommodates up to ${table.capacity} guests.`,
          "CAPACITY_EXCEEDED",
          400
        );
      }
      if (table.availabilityRules.length > 0) {
        throw new ReservationError(
          table.availabilityRules[0].notes ||
            `Table ${table.displayNumber} is blocked on this day.`,
          "TABLE_BLOCKED",
          409
        );
      }

      const conflict = await tx.reservation.findFirst({
        where: {
          id: { not: existing.id },
          tableId: table.id,
          status: { in: [...OCCUPYING_RESERVATION_STATUSES] },
          startsAt: { lt: schedule.endsAt },
          endsAt: { gt: schedule.startsAt },
        },
        select: { id: true },
      });

      if (conflict) {
        throw new ReservationError(
          `Table ${table.displayNumber} already has an overlapping reservation.`,
          "RESERVATION_CONFLICT",
          409
        );
      }

      const row = await tx.reservation.update({
        where: { id: existing.id },
        data: {
          tableId: table.id,
          startsAt: schedule.startsAt,
          endsAt: schedule.endsAt,
          guestCount: params.guests,
          ...(params.seatCode !== undefined
            ? { seatCodePreference: params.seatCode }
            : {}),
          ...(params.internalNotes !== undefined
            ? { internalNotes: params.internalNotes }
            : {}),
        },
        include: {
          customer: { select: { firstName: true, lastName: true, email: true } },
          table: {
            select: {
              displayNumber: true,
              zone: { select: { slug: true, displayName: true } },
            },
          },
        },
      });

      if (row.customer?.email) {
        await enqueueRescheduledNotifications(tx, {
          reservationId: row.id,
          bookingReference: row.bookingReference,
          guestName:
            [row.customer.firstName, row.customer.lastName].filter(Boolean).join(" ") ||
            "Guest",
          guestEmail: row.customer.email,
          tableNumber: row.table.displayNumber,
          zoneName: row.table.zone.displayName,
          date: formatZonedDate(row.startsAt, config.timezone),
          time: formatZonedTime(row.startsAt, config.timezone),
          timezone: config.timezone,
          durationMinutes: Math.round((row.endsAt.getTime() - row.startsAt.getTime()) / 60_000),
          guests: row.guestCount,
          seatCodePreference: row.seatCodePreference,
          startsAt: row.startsAt,
          endsAt: row.endsAt,
        });
      }

      return row;
    });

    return formatConfirmation(updated, config.timezone, {
      idempotentReplay: false,
      includeId: true,
    });
  } catch (err) {
    if (err instanceof ReservationError) throw err;
    if (isPgExclusionViolation(err)) {
      throw new ReservationError(
        "Target table and time conflict with an active reservation.",
        "RESERVATION_CONFLICT",
        409
      );
    }
    throw err;
  }
}

/**
 * Updates reservation status (arrival/SEATED, COMPLETED, NO_SHOW, CANCELLED, CONFIRMED).
 */
export async function updateReservationStatus(params: {
  reservationId: string;
  status: ReservationStatus;
  cancellationReason?: string;
}): Promise<ReservationConfirmation> {
  const config = await getLiveRestaurantConfig();
  const existing = await db.reservation.findUnique({
    where: { id: params.reservationId },
  });
  if (!existing) {
    throw new ReservationError("Reservation not found.", "NOT_FOUND", 404);
  }

  const now = new Date();
  const updated = await db.$transaction(async (tx) => {
    const row = await tx.reservation.update({
      where: { id: params.reservationId },
      data: {
        status: params.status,
        ...(params.status === "SEATED" && !existing.arrivedAt
          ? { arrivedAt: now }
          : {}),
        ...(params.status === "COMPLETED" && !existing.completedAt
          ? { completedAt: now }
          : {}),
        ...(params.status === "CANCELLED"
          ? {
              cancelledAt: existing.cancelledAt ?? now,
              cancellationReason: params.cancellationReason?.trim() || existing.cancellationReason,
            }
          : {}),
      },
      include: {
        customer: { select: { firstName: true, lastName: true, email: true } },
        table: {
          select: {
            displayNumber: true,
            zone: { select: { slug: true, displayName: true } },
          },
        },
      },
    });

    if (params.status === "CANCELLED" && existing.status !== "CANCELLED") {
      if (row.customer?.email) {
        await enqueueCancellationNotifications(tx, {
          reservationId: row.id,
          bookingReference: row.bookingReference,
          guestName:
            [row.customer.firstName, row.customer.lastName].filter(Boolean).join(" ") ||
            "Guest",
          guestEmail: row.customer.email,
          tableNumber: row.table.displayNumber,
          zoneName: row.table.zone.displayName,
          date: formatZonedDate(row.startsAt, config.timezone),
          time: formatZonedTime(row.startsAt, config.timezone),
          timezone: config.timezone,
          durationMinutes: Math.round((row.endsAt.getTime() - row.startsAt.getTime()) / 60_000),
          guests: row.guestCount,
          seatCodePreference: row.seatCodePreference,
          startsAt: row.startsAt,
          endsAt: row.endsAt,
          cancellationReason: row.cancellationReason,
        });
      } else {
        await cancelPendingReminders(tx, row.id);
      }
    } else if (params.status === "COMPLETED" || params.status === "NO_SHOW") {
      await cancelPendingReminders(tx, row.id);
    }

    return row;
  });

  return formatConfirmation(updated, config.timezone, {
    idempotentReplay: false,
    includeId: true,
  });
}

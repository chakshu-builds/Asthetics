import { after } from "next/server";
import { db } from "@/lib/db";
import { buildReservationManageUrl } from "./links";
import { getEmailProvider } from "./provider";
import {
  renderNotificationEmail,
  type NotificationTemplateInput,
} from "./templates";
import type {
  NotificationOutbox,
  NotificationType,
  Prisma,
} from "@prisma/client";

type TxClient = Prisma.TransactionClient;

export interface OutboxReservationContext {
  reservationId: string;
  bookingReference: string;
  guestName: string;
  guestEmail: string;
  tableNumber: string;
  zoneName: string;
  date: string;
  time: string;
  timezone: string;
  durationMinutes: number;
  guests: number;
  seatCodePreference?: string | null;
  startsAt: Date;
  endsAt: Date;
  source?: string;
  cancellationReason?: string | null;
}

function getReminderHoursBefore(): number {
  const raw = process.env.RESERVATION_REMINDER_HOURS_BEFORE?.trim();
  const parsed = raw ? Number.parseInt(raw, 10) : 24;
  return Number.isFinite(parsed) && parsed > 0 ? parsed : 24;
}

function sanitizeErrorMessage(err: unknown): string {
  const raw = err instanceof Error ? err.message : String(err);
  return raw
    .replace(/Bearer\s+[A-Za-z0-9._-]+/gi, "Bearer [REDACTED]")
    .replace(/re_[A-Za-z0-9_]+/g, "[REDACTED_KEY]")
    .slice(0, 400);
}

function buildBasePayload(
  ctx: OutboxReservationContext,
  type: NotificationType
): NotificationTemplateInput & { endsAtIso: string } {
  return {
    type,
    bookingReference: ctx.bookingReference,
    guestName: ctx.guestName,
    tableNumber: ctx.tableNumber,
    zoneName: ctx.zoneName,
    date: ctx.date,
    time: ctx.time,
    timezone: ctx.timezone,
    durationMinutes: ctx.durationMinutes,
    guests: ctx.guests,
    seatCodePreference: ctx.seatCodePreference ?? null,
    cancellationReason: ctx.cancellationReason ?? null,
    source: ctx.source,
    endsAtIso: ctx.endsAt.toISOString(),
  };
}

/**
 * Atomically enqueues confirmation, staff alert, and scheduled reminder
 * inside the caller's PostgreSQL reservation transaction.
 */
export async function enqueueBookingCreatedNotifications(
  tx: TxClient,
  ctx: OutboxReservationContext,
  now: Date = new Date()
): Promise<void> {
  const events: Prisma.NotificationOutboxCreateManyInput[] = [
    {
      reservationId: ctx.reservationId,
      type: "RESERVATION_CONFIRMATION",
      recipientEmail: ctx.guestEmail,
      subject: `Reservation Confirmed · ${ctx.bookingReference} — THE ASTHETICS`,
      status: "PENDING",
      idempotencyKey: `notif:${ctx.reservationId}:RESERVATION_CONFIRMATION:v1`,
      payload: buildBasePayload(ctx, "RESERVATION_CONFIRMATION") as unknown as Prisma.InputJsonValue,
      nextAttemptAt: now,
    },
  ];

  const staffEmail = process.env.STAFF_NOTIFICATION_EMAIL?.trim();
  if (staffEmail) {
    events.push({
      reservationId: ctx.reservationId,
      type: "STAFF_NEW_RESERVATION",
      recipientEmail: staffEmail,
      subject: `New Booking (${ctx.source ?? "ONLINE"}) · ${ctx.bookingReference} · ${ctx.tableNumber}`,
      status: "PENDING",
      idempotencyKey: `notif:${ctx.reservationId}:STAFF_NEW_RESERVATION:v1`,
      payload: buildBasePayload(ctx, "STAFF_NEW_RESERVATION") as unknown as Prisma.InputJsonValue,
      nextAttemptAt: now,
    });
  }

  const reminderAt = new Date(
    ctx.startsAt.getTime() - getReminderHoursBefore() * 3_600_000
  );
  if (reminderAt.getTime() > now.getTime()) {
    events.push({
      reservationId: ctx.reservationId,
      type: "RESERVATION_REMINDER",
      recipientEmail: ctx.guestEmail,
      subject: `Upcoming Seating Reminder · ${ctx.bookingReference} — THE ASTHETICS`,
      status: "PENDING",
      idempotencyKey: `notif:${ctx.reservationId}:RESERVATION_REMINDER:${ctx.startsAt.getTime()}`,
      payload: buildBasePayload(ctx, "RESERVATION_REMINDER") as unknown as Prisma.InputJsonValue,
      nextAttemptAt: reminderAt,
    });
  }

  await tx.notificationOutbox.createMany({
    data: events,
    skipDuplicates: true,
  });
}

export async function cancelPendingReminders(
  tx: TxClient,
  reservationId: string
): Promise<void> {
  await tx.notificationOutbox.updateMany({
    where: {
      reservationId,
      type: "RESERVATION_REMINDER",
      status: { in: ["PENDING", "FAILED"] },
    },
    data: {
      status: "CANCELLED",
      lockedAt: null,
      lockedBy: null,
    },
  });
}

/**
 * Atomically cancels stale reminders, enqueues reschedule notice,
 * and schedules a fresh reminder for the updated seating time.
 */
export async function enqueueRescheduledNotifications(
  tx: TxClient,
  ctx: OutboxReservationContext,
  now: Date = new Date()
): Promise<void> {
  await cancelPendingReminders(tx, ctx.reservationId);

  const version = ctx.startsAt.getTime();
  const events: Prisma.NotificationOutboxCreateManyInput[] = [
    {
      reservationId: ctx.reservationId,
      type: "RESERVATION_RESCHEDULED",
      recipientEmail: ctx.guestEmail,
      subject: `Reservation Updated · ${ctx.bookingReference} — THE ASTHETICS`,
      status: "PENDING",
      idempotencyKey: `notif:${ctx.reservationId}:RESERVATION_RESCHEDULED:${version}:${now.getTime()}`,
      payload: buildBasePayload(ctx, "RESERVATION_RESCHEDULED") as unknown as Prisma.InputJsonValue,
      nextAttemptAt: now,
    },
  ];

  const reminderAt = new Date(
    ctx.startsAt.getTime() - getReminderHoursBefore() * 3_600_000
  );
  if (reminderAt.getTime() > now.getTime()) {
    events.push({
      reservationId: ctx.reservationId,
      type: "RESERVATION_REMINDER",
      recipientEmail: ctx.guestEmail,
      subject: `Upcoming Seating Reminder · ${ctx.bookingReference} — THE ASTHETICS`,
      status: "PENDING",
      idempotencyKey: `notif:${ctx.reservationId}:RESERVATION_REMINDER:${version}`,
      payload: buildBasePayload(ctx, "RESERVATION_REMINDER") as unknown as Prisma.InputJsonValue,
      nextAttemptAt: reminderAt,
    });
  }

  await tx.notificationOutbox.createMany({
    data: events,
    skipDuplicates: true,
  });
}

export async function enqueueCancellationNotifications(
  tx: TxClient,
  ctx: OutboxReservationContext,
  now: Date = new Date()
): Promise<void> {
  await cancelPendingReminders(tx, ctx.reservationId);

  await tx.notificationOutbox.createMany({
    data: [
      {
        reservationId: ctx.reservationId,
        type: "RESERVATION_CANCELLATION",
        recipientEmail: ctx.guestEmail,
        subject: `Reservation Cancelled · ${ctx.bookingReference} — THE ASTHETICS`,
        status: "PENDING",
        idempotencyKey: `notif:${ctx.reservationId}:RESERVATION_CANCELLATION:v1`,
        payload: buildBasePayload(ctx, "RESERVATION_CANCELLATION") as unknown as Prisma.InputJsonValue,
        nextAttemptAt: now,
      },
    ],
    skipDuplicates: true,
  });
}

export interface ProcessOutboxResult {
  claimed: number;
  sent: number;
  failed: number;
  cancelled: number;
}

/**
 * Claims due outbox events using PostgreSQL FOR UPDATE SKIP LOCKED
 * for safe concurrent worker execution, renders emails with dynamic
 * signed management links, and applies exponential backoff on failure.
 */
export async function reserveDailyEmailQuota(
  dailyLimit: number,
  now: Date = new Date()
): Promise<boolean> {
  const dayStr = now.toISOString().slice(0, 10);
  const key = `email_daily_limit:${dayStr}`;
  const nextReset = new Date(
    Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + 1)
  );

  const rows = await db.$queryRaw<Array<{ count: number }>>`
    INSERT INTO "rate_limits" ("key", "count", "resetAt", "updatedAt")
    VALUES (${key}, 1, ${nextReset}, ${now})
    ON CONFLICT ("key") DO UPDATE
    SET
      "count" = CASE
        WHEN "rate_limits"."resetAt" <= ${now} THEN 1
        ELSE "rate_limits"."count" + 1
      END,
      "resetAt" = CASE
        WHEN "rate_limits"."resetAt" <= ${now} THEN ${nextReset}
        ELSE "rate_limits"."resetAt"
      END,
      "updatedAt" = ${now}
    WHERE
      "rate_limits"."resetAt" <= ${now}
      OR "rate_limits"."count" < ${dailyLimit}
    RETURNING "count";
  `;
  return rows.length > 0;
}

export async function releaseDailyEmailQuota(
  now: Date = new Date()
): Promise<void> {
  const dayStr = now.toISOString().slice(0, 10);
  const key = `email_daily_limit:${dayStr}`;
  await db.$executeRaw`
    UPDATE "rate_limits"
    SET "count" = GREATEST(0, "count" - 1), "updatedAt" = ${now}
    WHERE "key" = ${key};
  `;
}

export async function processNotificationOutbox(options?: {
  batchSize?: number;
  workerId?: string;
  now?: Date;
}): Promise<ProcessOutboxResult> {
  const batchSize = options?.batchSize ?? 25;
  const workerId = options?.workerId ?? `worker-${process.pid}`;
  const now = options?.now ?? new Date();
  const staleLockBefore = new Date(now.getTime() - 5 * 60_000);

  const claimed = await db.$queryRaw<NotificationOutbox[]>`
    UPDATE "notification_outbox"
    SET
      "status" = 'PROCESSING',
      "lockedAt" = ${now},
      "lockedBy" = ${workerId},
      "updatedAt" = ${now}
    WHERE "id" IN (
      SELECT "id"
      FROM "notification_outbox"
      WHERE "status" IN ('PENDING', 'FAILED')
        AND "attempts" < "maxAttempts"
        AND "nextAttemptAt" <= ${now}
        AND ("lockedAt" IS NULL OR "lockedAt" < ${staleLockBefore})
      ORDER BY "nextAttemptAt" ASC
      LIMIT ${batchSize}
      FOR UPDATE SKIP LOCKED
    )
    RETURNING *;
  `;

  const provider = getEmailProvider();
  let sent = 0;
  let failed = 0;
  let cancelled = 0;

  for (const row of claimed) {
    try {
      // Guard reminders against cancelled / completed / no-show / past reservations
      if (row.type === "RESERVATION_REMINDER" && row.reservationId) {
        const res = await db.reservation.findUnique({
          where: { id: row.reservationId },
          select: { status: true, startsAt: true },
        });
        if (
          !res ||
          (res.status !== "CONFIRMED" && res.status !== "PENDING") ||
          res.startsAt.getTime() <= now.getTime()
        ) {
          await db.notificationOutbox.update({
            where: { id: row.id },
            data: {
              status: "CANCELLED",
              lockedAt: null,
              lockedBy: null,
            },
          });
          cancelled += 1;
          continue;
        }
      }

      const rawPayload = row.payload as unknown as NotificationTemplateInput & {
        endsAtIso?: string;
      };

      const needsManageUrl =
        row.type === "RESERVATION_CONFIRMATION" ||
        row.type === "RESERVATION_RESCHEDULED" ||
        row.type === "RESERVATION_REMINDER";

      const manageUrl = needsManageUrl
        ? await buildReservationManageUrl(
            rawPayload.bookingReference,
            rawPayload.endsAtIso ? new Date(rawPayload.endsAtIso) : new Date(now.getTime() + 86_400_000)
          )
        : undefined;

      const rendered = renderNotificationEmail({
        ...rawPayload,
        type: row.type,
        manageUrl,
      });

      let quotaReserved = false;
      if (provider.name === "smtp" || provider.name === "resend") {
        const rawLimit = process.env.EMAIL_DAILY_LIMIT?.trim();
        const dailyLimit = rawLimit ? Number.parseInt(rawLimit, 10) : 400;
        if (Number.isFinite(dailyLimit) && dailyLimit > 0) {
          const allowed = await reserveDailyEmailQuota(dailyLimit, now);
          if (!allowed) {
            throw new Error(
              `Daily live email sending limit (${dailyLimit}) reached.`
            );
          }
          quotaReserved = true;
        }
      }

      let result: { provider: string; messageId: string };
      try {
        result = await provider.send({
          to: row.recipientEmail,
          subject: rendered.subject,
          html: rendered.html,
          text: rendered.text,
          idempotencyKey: row.idempotencyKey,
        });
      } catch (sendErr) {
        if (quotaReserved) {
          await releaseDailyEmailQuota(now).catch(() => {});
        }
        throw sendErr;
      }

      await db.notificationOutbox.update({
        where: { id: row.id },
        data: {
          status: "SENT",
          providerName: result.provider,
          providerMessageId: result.messageId,
          sentAt: new Date(),
          lastError: null,
          lockedAt: null,
          lockedBy: null,
        },
      });
      sent += 1;
    } catch (err) {
      const nextAttempts = row.attempts + 1;
      const backoffSeconds = Math.min(60 * 2 ** (nextAttempts - 1), 3600);
      const nextAttemptAt = new Date(now.getTime() + backoffSeconds * 1000);

      await db.notificationOutbox.update({
        where: { id: row.id },
        data: {
          status: "FAILED",
          attempts: nextAttempts,
          nextAttemptAt,
          lastError: sanitizeErrorMessage(err),
          lockedAt: null,
          lockedBy: null,
        },
      });
      failed += 1;
    }
  }

  return {
    claimed: claimed.length,
    sent,
    failed,
    cancelled,
  };
}

export async function retryOutboxNotification(id: string): Promise<NotificationOutbox> {
  return db.notificationOutbox.update({
    where: { id },
    data: {
      status: "PENDING",
      attempts: 0,
      nextAttemptAt: new Date(),
      lastError: null,
      lockedAt: null,
      lockedBy: null,
    },
  });
}

/**
 * Triggers non-blocking outbox processing right after the HTTP response completes
 * via Next.js `after()` — enabling immediate serverless delivery on Vercel Hobby
 * without requiring a continuously running background worker.
 */
export function dispatchOutboxAfterResponse(): void {
  if (process.env.VITEST === "true" || process.env.NODE_ENV === "test") {
    return;
  }
  try {
    after(async () => {
      try {
        await processNotificationOutbox({ batchSize: 25 });
      } catch {
        // Outbox row remains queued/failed with exponential backoff for cron/worker retry
      }
    });
  } catch {
    // Outside Next.js request scope; standalone worker or cron handles delivery
  }
}

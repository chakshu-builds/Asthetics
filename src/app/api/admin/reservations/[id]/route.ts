import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireAdminSession } from "@/lib/auth/session";
import { handleAdminApiError } from "@/lib/auth/http";
import { dispatchOutboxAfterResponse } from "@/lib/notifications/outbox";
import { recordAuditLog } from "@/lib/audit/logger";
import {
  formatZonedDate,
  formatZonedTime,
  getLiveRestaurantConfig,
} from "@/lib/config/restaurant";
import {
  rescheduleReservation,
  updateReservationStatus,
} from "@/lib/reservations/service";
import { AdminUpdateReservationSchema } from "@/lib/schemas/admin";
import { buildError } from "@/lib/schemas/dining";

export const dynamic = "force-dynamic";

export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    await requireAdminSession(req);
    const { id } = await params;
    const config = await getLiveRestaurantConfig();

    const r = await db.reservation.findUnique({
      where: { id },
      include: {
        table: {
          select: {
            id: true,
            displayNumber: true,
            capacity: true,
            zone: { select: { slug: true, displayName: true } },
          },
        },
        customer: {
          select: {
            id: true,
            firstName: true,
            lastName: true,
            email: true,
            phone: true,
          },
        },
      },
    });

    if (!r) {
      return NextResponse.json(
        buildError("Reservation not found.", "NOT_FOUND"),
        { status: 404 }
      );
    }

    return NextResponse.json({
      data: {
        id: r.id,
        bookingReference: r.bookingReference,
        status: r.status,
        source: r.source,
        tableId: r.tableId,
        tableNumber: r.table.displayNumber,
        zone: r.table.zone.slug,
        zoneName: r.table.zone.displayName,
        seatCodePreference: r.seatCodePreference,
        guests: r.guestCount,
        date: formatZonedDate(r.startsAt, config.timezone),
        time: formatZonedTime(r.startsAt, config.timezone),
        startsAt: r.startsAt.toISOString(),
        endsAt: r.endsAt.toISOString(),
        specialRequests: r.specialRequests,
        internalNotes: r.internalNotes,
        cancellationReason: r.cancellationReason,
        arrivedAt: r.arrivedAt?.toISOString() ?? null,
        completedAt: r.completedAt?.toISOString() ?? null,
        cancelledAt: r.cancelledAt?.toISOString() ?? null,
        createdAt: r.createdAt.toISOString(),
        customer: r.customer,
      },
    });
  } catch (err) {
    return handleAdminApiError(err, "/api/admin/reservations/[id] GET");
  }
}

export async function PATCH(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const actor = await requireAdminSession(req);
    const { id } = await params;

    let body: unknown;
    try {
      body = await req.json();
    } catch {
      return NextResponse.json(
        buildError("Invalid JSON request body", "INVALID_JSON"),
        { status: 400 }
      );
    }

    const parsed = AdminUpdateReservationSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        buildError("Validation failed", "VALIDATION_ERROR", parsed.error.flatten()),
        { status: 400 }
      );
    }

    const data = parsed.data;
    if (data.action === "reschedule") {
      if (!data.tableId || !data.date || !data.time || !data.guests) {
        return NextResponse.json(
          buildError(
            "tableId, date, time, and guests are required to reschedule.",
            "VALIDATION_ERROR"
          ),
          { status: 400 }
        );
      }

      const updated = await rescheduleReservation({
        reservationId: id,
        tableId: data.tableId,
        date: data.date,
        time: data.time,
        guests: data.guests,
        seatCode: data.seatCode,
        internalNotes: data.internalNotes,
      });

      await recordAuditLog({
        actor,
        action: "RESERVATION_RESCHEDULED",
        targetType: "Reservation",
        targetId: updated.bookingReference,
        metadata: {
          tableId: updated.tableId,
          date: updated.date,
          time: updated.time,
          guests: updated.guests,
        },
      });

      dispatchOutboxAfterResponse();

      return NextResponse.json({ data: updated });
    }

    if (!data.status) {
      return NextResponse.json(
        buildError("status is required for status updates.", "VALIDATION_ERROR"),
        { status: 400 }
      );
    }

    const updated = await updateReservationStatus({
      reservationId: id,
      status: data.status,
      cancellationReason: data.cancellationReason,
    });

    await recordAuditLog({
      actor,
      action:
        data.status === "CANCELLED"
          ? "RESERVATION_CANCELLED_ADMIN"
          : "RESERVATION_STATUS_UPDATED",
      targetType: "Reservation",
      targetId: updated.bookingReference,
      metadata: {
        status: updated.status,
        ...(data.cancellationReason ? { reason: data.cancellationReason } : {}),
      },
    });

    dispatchOutboxAfterResponse();

    return NextResponse.json({ data: updated });
  } catch (err) {
    return handleAdminApiError(err, "/api/admin/reservations/[id] PATCH");
  }
}

export async function DELETE(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const actor = await requireAdminSession(req);
    const { id } = await params;

    let reason: string | undefined;
    try {
      const body = (await req.json()) as { cancellationReason?: string };
      reason = body?.cancellationReason;
    } catch {
      // Optional body
    }

    const updated = await updateReservationStatus({
      reservationId: id,
      status: "CANCELLED",
      cancellationReason: reason,
    });

    await recordAuditLog({
      actor,
      action: "RESERVATION_CANCELLED_ADMIN",
      targetType: "Reservation",
      targetId: updated.bookingReference,
      metadata: {
        status: updated.status,
        ...(reason ? { reason } : {}),
      },
    });

    dispatchOutboxAfterResponse();

    return NextResponse.json({ data: updated });
  } catch (err) {
    return handleAdminApiError(err, "/api/admin/reservations/[id] DELETE");
  }
}

import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/lib/db";
import { verifyReservationManageToken } from "@/lib/notifications/links";
import { updateReservationStatus, ReservationError } from "@/lib/reservations/service";
import { dispatchOutboxAfterResponse } from "@/lib/notifications/outbox";
import { BookingReferenceSchema } from "@/lib/schemas/reservation";
import { buildError } from "@/lib/schemas/dining";
import { checkPersistentRateLimit, getClientIp } from "@/lib/security/rateLimit";
import { readJsonBodyWithLimit, RequestBodyError } from "@/lib/security/http";

export const dynamic = "force-dynamic";

const ManageCancelSchema = z.object({
  bookingReference: BookingReferenceSchema,
  manageToken: z.string().min(20).max(1024),
});

/**
 * POST /api/reservations/manage/cancel
 * Cancels a reservation via a signed email management token.
 * GET requests NEVER mutate state (protects against automated email link scanners).
 */
export async function POST(req: NextRequest) {
  const ip = getClientIp(req);
  const rl = await checkPersistentRateLimit("reservations_manage", ip, 30, 60_000);
  if (!rl.allowed) {
    return NextResponse.json(
      buildError("Too many requests. Please wait a moment.", "RATE_LIMITED"),
      { status: 429, headers: { "Retry-After": String(rl.retryAfterSeconds) } }
    );
  }

  let body: unknown;
  try {
    body = await readJsonBodyWithLimit(req, 8_192);
  } catch (err) {
    if (err instanceof RequestBodyError) {
      return NextResponse.json(buildError(err.message, err.code), {
        status: err.statusCode,
      });
    }
    return NextResponse.json(
      buildError("Invalid JSON request body", "INVALID_JSON"),
      { status: 400 }
    );
  }

  const parsed = ManageCancelSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      buildError("Invalid cancellation request", "VALIDATION_ERROR"),
      { status: 400 }
    );
  }

  const { bookingReference, manageToken } = parsed.data;
  const valid = await verifyReservationManageToken(manageToken, bookingReference);
  if (!valid) {
    return NextResponse.json(
      buildError("Management link is invalid or expired.", "UNAUTHORIZED"),
      { status: 403 }
    );
  }

  try {
    const record = await db.reservation.findUnique({
      where: { bookingReference },
      select: { id: true, status: true },
    });
    if (!record) {
      return NextResponse.json(
        buildError("Reservation not found.", "NOT_FOUND"),
        { status: 404 }
      );
    }

    const updated = await updateReservationStatus({
      reservationId: record.id,
      status: "CANCELLED",
      cancellationReason: "Cancelled by guest via email management link",
    });

    dispatchOutboxAfterResponse();

    return NextResponse.json({ data: updated });
  } catch (err) {
    if (err instanceof ReservationError) {
      return NextResponse.json(buildError(err.message, err.code), {
        status: err.statusCode,
      });
    }
    console.error("[/api/reservations/manage/cancel] unexpected error");
    return NextResponse.json(
      buildError("Failed to cancel reservation", "CANCEL_ERROR"),
      { status: 500 }
    );
  }
}

import { NextRequest, NextResponse } from "next/server";
import { buildError } from "@/lib/schemas/dining";
import { CancelReservationSchema } from "@/lib/schemas/reservation";
import { cancelReservation, ReservationError } from "@/lib/reservations/service";
import { dispatchOutboxAfterResponse } from "@/lib/notifications/outbox";
import { checkPersistentRateLimit, getClientIp } from "@/lib/security/rateLimit";
import { readJsonBodyWithLimit, RequestBodyError } from "@/lib/security/http";

export const dynamic = "force-dynamic";

/**
 * POST /api/reservations/cancel
 * Cancels a reservation when bookingReference + cancellationToken match.
 */
export async function POST(req: NextRequest) {
  const ip = getClientIp(req);
  const rl = await checkPersistentRateLimit("reservations_manage", ip, 30, 60_000);
  if (!rl.allowed) {
    return NextResponse.json(
      buildError("Too many requests. Please wait a moment.", "RATE_LIMITED"),
      {
        status: 429,
        headers: { "Retry-After": String(rl.retryAfterSeconds) },
      }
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

  const parsed = CancelReservationSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      buildError("Invalid cancellation request", "VALIDATION_ERROR", parsed.error.flatten()),
      { status: 400 }
    );
  }

  try {
    const result = await cancelReservation(parsed.data);
    dispatchOutboxAfterResponse();
    return NextResponse.json({ data: result });
  } catch (err) {
    if (err instanceof ReservationError) {
      return NextResponse.json(buildError(err.message, err.code), {
        status: err.statusCode,
      });
    }
    console.error("[/api/reservations/cancel] unexpected error");
    return NextResponse.json(
      buildError("Failed to cancel reservation", "CANCEL_ERROR"),
      { status: 500 }
    );
  }
}

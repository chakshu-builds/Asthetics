import { NextRequest, NextResponse } from "next/server";
import { buildError } from "@/lib/schemas/dining";
import { CreateReservationSchema } from "@/lib/schemas/reservation";
import { createReservation, ReservationError } from "@/lib/reservations/service";
import { dispatchOutboxAfterResponse } from "@/lib/notifications/outbox";
import {
  checkPersistentRateLimit,
  getClientIp,
} from "@/lib/security/rateLimit";
import { readJsonBodyWithLimit, RequestBodyError } from "@/lib/security/http";

export const dynamic = "force-dynamic";

/**
 * POST /api/reservations
 * Creates a confirmed reservation for a full table (with optional seat viewpoint preference).
 * Supports Idempotency-Key header or body.idempotencyKey.
 */
export async function POST(req: NextRequest) {
  const ip = getClientIp(req);
  const rl = await checkPersistentRateLimit("reservations_create", ip, 20, 60_000);
  if (!rl.allowed) {
    return NextResponse.json(
      buildError("Too many reservation attempts. Please wait a moment.", "RATE_LIMITED"),
      {
        status: 429,
        headers: { "Retry-After": String(rl.retryAfterSeconds) },
      }
    );
  }

  let body: unknown;
  try {
    body = await readJsonBodyWithLimit(req, 16_384);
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

  const parsed = CreateReservationSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      buildError("Validation failed", "VALIDATION_ERROR", parsed.error.flatten()),
      { status: 400 }
    );
  }

  if (parsed.data.website && parsed.data.website.trim().length > 0) {
    return NextResponse.json(
      buildError("Unable to process request.", "BOT_DETECTED"),
      { status: 400 }
    );
  }

  // Per-recipient email cooldown (prevents booking/email spam across serverless instances)
  const emailRl = await checkPersistentRateLimit(
    "email_cooldown",
    parsed.data.email,
    5,
    600_000
  );
  if (!emailRl.allowed) {
    return NextResponse.json(
      buildError(
        "Too many reservations for this email address. Please wait a few minutes.",
        "EMAIL_COOLDOWN"
      ),
      {
        status: 429,
        headers: { "Retry-After": String(emailRl.retryAfterSeconds) },
      }
    );
  }

  const headerIdem = req.headers.get("idempotency-key")?.trim();
  const idempotencyKey = parsed.data.idempotencyKey ?? headerIdem;

  try {
    const confirmation = await createReservation({
      tableId: parsed.data.tableId,
      seatCode: parsed.data.seatCode,
      date: parsed.data.date,
      time: parsed.data.time,
      guests: parsed.data.guests,
      firstName: parsed.data.firstName,
      lastName: parsed.data.lastName,
      email: parsed.data.email,
      phone: parsed.data.phone,
      specialRequests: parsed.data.specialRequests,
      idempotencyKey: idempotencyKey || undefined,
    });

    dispatchOutboxAfterResponse();

    return NextResponse.json(
      { data: confirmation },
      { status: confirmation.idempotentReplay ? 200 : 201 }
    );
  } catch (err) {
    if (err instanceof ReservationError) {
      return NextResponse.json(
        buildError(err.message, err.code),
        { status: err.statusCode }
      );
    }
    console.error("[/api/reservations] unexpected error");
    return NextResponse.json(
      buildError("Unable to complete reservation", "RESERVATION_ERROR"),
      { status: 500 }
    );
  }
}

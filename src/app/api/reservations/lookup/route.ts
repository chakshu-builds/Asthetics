import { NextRequest, NextResponse } from "next/server";
import { buildError } from "@/lib/schemas/dining";
import { LookupReservationSchema } from "@/lib/schemas/reservation";
import { lookupReservation, ReservationError } from "@/lib/reservations/service";
import { checkPersistentRateLimit, getClientIp } from "@/lib/security/rateLimit";
import { readJsonBodyWithLimit, RequestBodyError } from "@/lib/security/http";

export const dynamic = "force-dynamic";

/**
 * POST /api/reservations/lookup
 * Looks up a reservation using bookingReference + cancellationToken in the body
 * (POST avoids leaking tokens into URL query logs).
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

  const parsed = LookupReservationSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      buildError("Invalid lookup credentials", "VALIDATION_ERROR", parsed.error.flatten()),
      { status: 400 }
    );
  }

  try {
    const reservation = await lookupReservation(parsed.data);
    return NextResponse.json({ data: reservation });
  } catch (err) {
    if (err instanceof ReservationError) {
      return NextResponse.json(buildError(err.message, err.code), {
        status: err.statusCode,
      });
    }
    console.error("[/api/reservations/lookup] unexpected error");
    return NextResponse.json(
      buildError("Failed to look up reservation", "LOOKUP_ERROR"),
      { status: 500 }
    );
  }
}

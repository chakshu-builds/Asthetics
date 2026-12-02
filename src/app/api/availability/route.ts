import { NextRequest, NextResponse } from "next/server";
import { buildError } from "@/lib/schemas/dining";
import { AvailabilityQuerySchema } from "@/lib/schemas/reservation";
import { getAvailability } from "@/lib/reservations/availability";
import { checkRateLimit, getClientIp } from "@/lib/security/rateLimit";

export const dynamic = "force-dynamic";

/**
 * GET /api/availability
 * Query params: ?date=YYYY-MM-DD&time=HH:mm&guests=1..4&zone=Window|Dining|Terrace|Sunset
 * Never exposes customer details or reservation records.
 */
export async function GET(req: NextRequest) {
  const ip = getClientIp(req);
  const rl = checkRateLimit("availability", ip, 90, 60_000);
  if (!rl.allowed) {
    return NextResponse.json(
      buildError("Too many availability requests. Please wait a moment.", "RATE_LIMITED"),
      {
        status: 429,
        headers: { "Retry-After": String(rl.retryAfterSeconds) },
      }
    );
  }

  const parsed = AvailabilityQuerySchema.safeParse(
    Object.fromEntries(req.nextUrl.searchParams)
  );

  if (!parsed.success) {
    return NextResponse.json(
      buildError("Invalid availability parameters", "VALIDATION_ERROR", parsed.error.flatten()),
      { status: 400 }
    );
  }

  try {
    const data = await getAvailability(parsed.data);
    return NextResponse.json({ data });
  } catch {
    console.error("[/api/availability] error");
    return NextResponse.json(
      buildError("Failed to evaluate table availability", "AVAILABILITY_ERROR"),
      { status: 500 }
    );
  }
}

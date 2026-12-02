import { timingSafeEqual } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { processNotificationOutbox } from "@/lib/notifications/outbox";
import { buildError } from "@/lib/schemas/dining";
import { checkRateLimit, getClientIp } from "@/lib/security/rateLimit";

export const dynamic = "force-dynamic";

function verifyCronSecret(req: NextRequest): boolean {
  const configured = process.env.CRON_SECRET?.trim();
  if (!configured || configured.length < 16) {
    return false;
  }
  const auth = req.headers.get("authorization") || "";
  const match = auth.match(/^Bearer\s+(.+)$/i);
  if (!match) return false;

  const expected = Buffer.from(configured, "utf8");
  const actual = Buffer.from(match[1].trim(), "utf8");
  if (expected.length !== actual.length) return false;
  return timingSafeEqual(expected, actual);
}

async function handleProcess(req: NextRequest) {
  const ip = getClientIp(req);
  const rl = checkRateLimit("internal_cron_notifications", ip, 30, 60_000);
  if (!rl.allowed) {
    return NextResponse.json(
      buildError("Too many requests", "RATE_LIMITED"),
      { status: 429, headers: { "Retry-After": String(rl.retryAfterSeconds) } }
    );
  }

  if (!verifyCronSecret(req)) {
    return NextResponse.json(
      buildError("Unauthorized cron invocation", "UNAUTHORIZED"),
      { status: 401 }
    );
  }

  const result = await processNotificationOutbox({ batchSize: 25 });
  return NextResponse.json({ data: result });
}

export async function GET(req: NextRequest) {
  return handleProcess(req);
}

export async function POST(req: NextRequest) {
  return handleProcess(req);
}

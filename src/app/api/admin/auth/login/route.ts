import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { verifyPassword } from "@/lib/auth/password";
import {
  getSessionCookieOptions,
  signAdminSession,
  verifyCsrfOrigin,
} from "@/lib/auth/session";
import { recordAuditLog } from "@/lib/audit/logger";
import { AdminLoginSchema } from "@/lib/schemas/admin";
import { buildError } from "@/lib/schemas/dining";
import { checkPersistentRateLimit, getClientIp } from "@/lib/security/rateLimit";
import { readJsonBodyWithLimit, RequestBodyError } from "@/lib/security/http";

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  if (!verifyCsrfOrigin(req)) {
    return NextResponse.json(
      buildError("Invalid request origin.", "CSRF_FORBIDDEN"),
      { status: 403 }
    );
  }

  let body: unknown;
  try {
    body = await readJsonBodyWithLimit(req, 4096);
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

  const parsed = AdminLoginSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      buildError("Invalid login credentials", "VALIDATION_ERROR", parsed.error.flatten()),
      { status: 400 }
    );
  }

  const ip = getClientIp(req);
  const { email, password } = parsed.data;

  // Rate limit login attempts per IP + email (5 attempts per 15 minutes)
  const rl = await checkPersistentRateLimit("admin_login", `${ip}:${email}`, 5, 15 * 60_000);
  if (!rl.allowed) {
    return NextResponse.json(
      buildError(
        "Too many login attempts. Please try again later.",
        "RATE_LIMITED"
      ),
      {
        status: 429,
        headers: { "Retry-After": String(rl.retryAfterSeconds) },
      }
    );
  }

  const user = await db.adminUser.findUnique({
    where: { email },
  });

  if (!user || !user.isActive || !verifyPassword(password, user.passwordHash)) {
    return NextResponse.json(
      buildError("Invalid email or password.", "INVALID_CREDENTIALS"),
      { status: 401 }
    );
  }

  await db.adminUser.update({
    where: { id: user.id },
    data: { lastLoginAt: new Date() },
  });

  const sessionUser = {
    id: user.id,
    email: user.email,
    name: user.name,
    role: user.role,
    tokenVersion: user.tokenVersion,
  };

  const token = await signAdminSession(sessionUser);
  await recordAuditLog({
    actor: sessionUser,
    action: "ADMIN_LOGIN_SUCCESS",
    targetType: "AdminUser",
    targetId: user.id,
  });

  const res = NextResponse.json({ data: { user: sessionUser } });
  const cookieOpts = getSessionCookieOptions(req);
  res.cookies.set(cookieOpts.name, token, cookieOpts);
  return res;
}

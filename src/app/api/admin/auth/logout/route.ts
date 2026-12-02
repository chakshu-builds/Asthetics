import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import {
  ADMIN_SESSION_COOKIE,
  getOptionalAdminSession,
  isHttpsRequest,
  verifyCsrfOrigin,
} from "@/lib/auth/session";
import { recordAuditLog } from "@/lib/audit/logger";
import { buildError } from "@/lib/schemas/dining";

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  if (!verifyCsrfOrigin(req)) {
    return NextResponse.json(
      buildError("Invalid request origin.", "CSRF_FORBIDDEN"),
      { status: 403 }
    );
  }

  const session = await getOptionalAdminSession(req);
  if (session) {
    // Increment tokenVersion so any stolen copy of this JWT is immediately revoked
    await db.adminUser.update({
      where: { id: session.id },
      data: { tokenVersion: { increment: 1 } },
    });

    await recordAuditLog({
      actor: session,
      action: "ADMIN_LOGOUT",
      targetType: "AdminUser",
      targetId: session.id,
    });
  }

  const res = NextResponse.json({ data: { loggedOut: true } });
  res.cookies.set(ADMIN_SESSION_COOKIE, "", {
    httpOnly: true,
    sameSite: "lax",
    secure: isHttpsRequest(req),
    path: "/",
    maxAge: 0,
  });
  return res;
}

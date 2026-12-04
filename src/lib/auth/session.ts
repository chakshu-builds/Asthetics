import { SignJWT, jwtVerify } from "jose";
import { cookies } from "next/headers";
import type { NextRequest } from "next/server";
import { db } from "@/lib/db";
import type { AdminRole } from "@prisma/client";

export const ADMIN_SESSION_COOKIE = "asthetics_admin_session";
const SESSION_TTL_SECONDS = 60 * 60 * 12; // 12 hours

export class AuthError extends Error {
  constructor(
    message: string,
    public readonly code: string,
    public readonly statusCode: number
  ) {
    super(message);
    this.name = "AuthError";
  }
}

export interface AdminSessionUser {
  id: string;
  email: string;
  name: string;
  role: AdminRole;
  tokenVersion: number;
}

function getSessionSecretKey(): Uint8Array {
  const raw = process.env.ADMIN_SESSION_SECRET?.trim();
  if (raw && raw.length >= 32) {
    return new TextEncoder().encode(raw);
  }
  if (process.env.NODE_ENV === "production") {
    throw new Error(
      "ADMIN_SESSION_SECRET must be configured with at least 32 characters in production."
    );
  }
  return new TextEncoder().encode(
    "dev-only-asthetics-admin-session-secret-change-in-prod"
  );
}

export async function signAdminSession(user: AdminSessionUser): Promise<string> {
  return new SignJWT({
    email: user.email,
    name: user.name,
    role: user.role,
    ver: user.tokenVersion,
  })
    .setProtectedHeader({ alg: "HS256" })
    .setIssuer("the-asthetics")
    .setAudience("the-asthetics-admin")
    .setSubject(user.id)
    .setIssuedAt()
    .setExpirationTime(`${SESSION_TTL_SECONDS}s`)
    .sign(getSessionSecretKey());
}

export async function verifyAdminToken(
  token: string
): Promise<AdminSessionUser | null> {
  if (!token) return null;
  try {
    const { payload } = await jwtVerify(token, getSessionSecretKey(), {
      algorithms: ["HS256"],
      issuer: "the-asthetics",
      audience: "the-asthetics-admin",
    });
    if (
      typeof payload.sub !== "string" ||
      typeof payload.email !== "string" ||
      typeof payload.name !== "string" ||
      typeof payload.ver !== "number" ||
      (payload.role !== "ADMIN" && payload.role !== "STAFF")
    ) {
      return null;
    }
    return {
      id: payload.sub,
      email: payload.email,
      name: payload.name,
      role: payload.role,
      tokenVersion: payload.ver,
    };
  } catch {
    return null;
  }
}

export function isHttpsRequest(req?: NextRequest): boolean {
  if (process.env.COOKIE_SECURE === "true") return true;
  if (process.env.COOKIE_SECURE === "false") return false;
  if (req) {
    if (process.env.TRUST_PROXY === "true") {
      const proto = req.headers.get("x-forwarded-proto")?.split(",")[0]?.trim();
      if (proto === "https") return true;
      if (proto === "http") return false;
    }
    return req.nextUrl.protocol === "https:";
  }
  return process.env.NODE_ENV === "production";
}

export function getSessionCookieOptions(req?: NextRequest) {
  return {
    name: ADMIN_SESSION_COOKIE,
    httpOnly: true,
    sameSite: "lax" as const,
    secure: isHttpsRequest(req),
    path: "/",
    maxAge: SESSION_TTL_SECONDS,
  };
}

function getExpectedHost(req: NextRequest): string | null {
  if (process.env.TRUST_PROXY === "true") {
    const fwdHost = req.headers.get("x-forwarded-host")?.split(",")[0]?.trim();
    if (fwdHost) return fwdHost;
  }
  return req.headers.get("host");
}

/**
 * Verifies Origin / Referer on mutating admin requests as defense-in-depth CSRF protection
 * alongside SameSite=Lax HTTP-only cookies.
 */
export function verifyCsrfOrigin(req: NextRequest): boolean {
  const method = req.method.toUpperCase();
  if (method === "GET" || method === "HEAD" || method === "OPTIONS") {
    return true;
  }
  const secFetchSite = req.headers.get("sec-fetch-site")?.toLowerCase();
  if (secFetchSite === "cross-site") {
    return false;
  }
  const host = getExpectedHost(req);
  const origin = req.headers.get("origin");
  const referer = req.headers.get("referer");

  if (origin) {
    if (!host) return false;
    try {
      return new URL(origin).host === host;
    } catch {
      return false;
    }
  }

  if (referer) {
    if (!host) return false;
    try {
      return new URL(referer).host === host;
    } catch {
      return false;
    }
  }

  // Non-browser API clients (e.g. curl/tests without Origin or Referer)
  return true;
}

/**
 * Server-side session verification + live DB active/role/tokenVersion check.
 * Rejects revoked sessions immediately after logout or password rotation.
 */
export async function requireAdminSession(
  req?: NextRequest,
  allowedRoles?: AdminRole[]
): Promise<AdminSessionUser> {
  if (req && !verifyCsrfOrigin(req)) {
    throw new AuthError("Invalid request origin.", "CSRF_FORBIDDEN", 403);
  }

  let rawToken: string | undefined;
  if (req) {
    rawToken = req.cookies.get(ADMIN_SESSION_COOKIE)?.value;
  } else {
    const cookieStore = await cookies();
    rawToken = cookieStore.get(ADMIN_SESSION_COOKIE)?.value;
  }

  if (!rawToken) {
    throw new AuthError("Authentication required.", "UNAUTHORIZED", 401);
  }

  const decoded = await verifyAdminToken(rawToken);
  if (!decoded) {
    throw new AuthError("Session expired or invalid.", "UNAUTHORIZED", 401);
  }

  const dbUser = await db.adminUser.findUnique({
    where: { id: decoded.id },
    select: {
      id: true,
      email: true,
      name: true,
      role: true,
      isActive: true,
      tokenVersion: true,
    },
  });

  if (!dbUser || !dbUser.isActive || dbUser.tokenVersion !== decoded.tokenVersion) {
    throw new AuthError("Session revoked or account inactive.", "UNAUTHORIZED", 401);
  }

  if (allowedRoles && !allowedRoles.includes(dbUser.role)) {
    throw new AuthError(
      "Insufficient permissions for this action.",
      "FORBIDDEN",
      403
    );
  }

  return {
    id: dbUser.id,
    email: dbUser.email,
    name: dbUser.name,
    role: dbUser.role,
    tokenVersion: dbUser.tokenVersion,
  };
}

/**
 * Non-throwing helper for Server Components (/admin layout/pages).
 */
export async function getOptionalAdminSession(
  req?: NextRequest
): Promise<AdminSessionUser | null> {
  try {
    return await requireAdminSession(req);
  } catch {
    return null;
  }
}

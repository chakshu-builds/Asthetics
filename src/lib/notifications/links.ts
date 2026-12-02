import { SignJWT, jwtVerify } from "jose";
import { getPublicSiteUrl } from "@/lib/config/siteUrl";

const LINK_ISSUER = "the-asthetics";
const LINK_AUDIENCE = "the-asthetics-manage";

function getLinkSecretKey(): Uint8Array {
  const raw =
    process.env.RESERVATION_LINK_SECRET?.trim() ||
    process.env.ADMIN_SESSION_SECRET?.trim();
  if (raw && raw.length >= 32) {
    return new TextEncoder().encode(raw);
  }
  if (process.env.NODE_ENV === "production") {
    throw new Error(
      "RESERVATION_LINK_SECRET (or ADMIN_SESSION_SECRET) must be at least 32 characters in production."
    );
  }
  return new TextEncoder().encode(
    "dev-only-asthetics-reservation-link-secret-change-in-prod"
  );
}

/**
 * Signs a short-lived reservation management token scoped strictly to `bookingReference`,
 * issuer, and audience. Generated dynamically at email dispatch time.
 */
export async function signReservationManageToken(
  bookingReference: string,
  expiresAt: Date
): Promise<string> {
  const minExp = Math.floor(Date.now() / 1000) + 60 * 60 * 24;
  const targetExp = Math.max(
    minExp,
    Math.floor(expiresAt.getTime() / 1000) + 60 * 60 * 24
  );

  return new SignJWT({
    ref: bookingReference,
    purpose: "manage_reservation",
  })
    .setProtectedHeader({ alg: "HS256" })
    .setIssuer(LINK_ISSUER)
    .setAudience(LINK_AUDIENCE)
    .setIssuedAt()
    .setExpirationTime(targetExp)
    .sign(getLinkSecretKey());
}

export async function verifyReservationManageToken(
  token: string,
  expectedRef: string
): Promise<boolean> {
  if (!token || !expectedRef) return false;
  try {
    const { payload } = await jwtVerify(token, getLinkSecretKey(), {
      algorithms: ["HS256"],
      issuer: LINK_ISSUER,
      audience: LINK_AUDIENCE,
    });
    return (
      payload.purpose === "manage_reservation" &&
      typeof payload.ref === "string" &&
      payload.ref.toUpperCase() === expectedRef.trim().toUpperCase()
    );
  } catch {
    return false;
  }
}

export async function buildReservationManageUrl(
  bookingReference: string,
  endsAt: Date
): Promise<string> {
  const baseUrl = getPublicSiteUrl();
  const token = await signReservationManageToken(bookingReference, endsAt);
  const qs = new URLSearchParams({
    ref: bookingReference,
    m: token,
  });
  return `${baseUrl}/reservations/manage?${qs.toString()}`;
}

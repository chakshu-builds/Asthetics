import crypto from "node:crypto";

const REF_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

/**
 * Generates a unique, human-readable booking reference (e.g. "AST-7K4M9P").
 */
export function generateBookingReference(): string {
  const bytes = crypto.randomBytes(6);
  let code = "";
  for (let i = 0; i < 6; i++) {
    code += REF_ALPHABET[bytes[i] % REF_ALPHABET.length];
  }
  return `AST-${code}`;
}

/**
 * Generates a cryptographically secure 256-bit cancellation token (URL-safe).
 * Only the SHA-256 hash is persisted in PostgreSQL.
 */
export function generateCancellationToken(): {
  rawToken: string;
  tokenHash: string;
} {
  const rawToken = crypto.randomBytes(32).toString("base64url");
  const tokenHash = hashCancellationToken(rawToken);
  return { rawToken, tokenHash };
}

/**
 * Computes the SHA-256 hex digest of a raw cancellation token.
 */
export function hashCancellationToken(rawToken: string): string {
  return crypto.createHash("sha256").update(rawToken, "utf8").digest("hex");
}

/**
 * Constant-time comparison between a raw token and a stored SHA-256 hex hash.
 */
export function verifyCancellationToken(
  rawToken: string,
  storedHash: string | null | undefined
): boolean {
  if (!rawToken || !storedHash) return false;
  const candidateHash = hashCancellationToken(rawToken);
  const a = Buffer.from(candidateHash, "hex");
  const b = Buffer.from(storedHash, "hex");
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

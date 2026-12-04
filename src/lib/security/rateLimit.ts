import type { NextRequest } from "next/server";
import { db } from "@/lib/db";

interface RateBucket {
  count: number;
  resetAt: number;
}

const buckets = new Map<string, RateBucket>();
const MAX_IN_MEMORY_BUCKETS = 10_000;
const IN_MEMORY_PRUNE_INTERVAL_MS = 60_000;
const DB_PRUNE_INTERVAL_MS = 5 * 60_000;
let lastMemoryPruneAt = 0;
let lastDbPruneAt = 0;

/**
 * Removes expired in-memory rate-limit buckets and bounds total map size.
 */
export function pruneExpiredInMemoryBuckets(now: number = Date.now()): number {
  let removed = 0;
  for (const [key, bucket] of buckets.entries()) {
    if (bucket.resetAt <= now) {
      buckets.delete(key);
      removed += 1;
    }
  }
  while (buckets.size > MAX_IN_MEMORY_BUCKETS) {
    const oldestKey = buckets.keys().next().value;
    if (!oldestKey) break;
    buckets.delete(oldestKey);
    removed += 1;
  }
  lastMemoryPruneAt = now;
  return removed;
}

/**
 * Removes expired PostgreSQL rate-limit rows without touching active windows.
 */
export async function pruneExpiredPersistentRateLimits(
  now: Date = new Date()
): Promise<number> {
  lastDbPruneAt = now.getTime();
  const result = await db.rateLimitBucket.deleteMany({
    where: { resetAt: { lte: now } },
  });
  return result.count;
}

export interface RateLimitResult {
  allowed: boolean;
  remaining: number;
  retryAfterSeconds: number;
}

/**
 * In-memory sliding-reset rate limiter per (scope + clientKey).
 */
export function checkRateLimit(
  scope: string,
  clientKey: string,
  maxRequests: number,
  windowMs: number
): RateLimitResult {
  const now = Date.now();
  if (
    buckets.size >= 500 ||
    now - lastMemoryPruneAt >= IN_MEMORY_PRUNE_INTERVAL_MS
  ) {
    pruneExpiredInMemoryBuckets(now);
  }
  const key = `${scope}:${clientKey}`;
  const existing = buckets.get(key);

  if (!existing || existing.resetAt <= now) {
    buckets.set(key, { count: 1, resetAt: now + windowMs });
    return {
      allowed: true,
      remaining: Math.max(0, maxRequests - 1),
      retryAfterSeconds: 0,
    };
  }

  if (existing.count >= maxRequests) {
    return {
      allowed: false,
      remaining: 0,
      retryAfterSeconds: Math.max(1, Math.ceil((existing.resetAt - now) / 1000)),
    };
  }

  existing.count += 1;
  return {
    allowed: true,
    remaining: Math.max(0, maxRequests - existing.count),
    retryAfterSeconds: 0,
  };
}

/**
 * PostgreSQL-backed persistent rate limiter for multi-instance production deployments.
 * Uses an atomic UPSERT on `rate_limits`.
 */
export async function checkPersistentRateLimit(
  scope: string,
  clientKey: string,
  maxRequests: number,
  windowMs: number
): Promise<RateLimitResult> {
  const key = `${scope}:${clientKey}`;
  const now = new Date();
  const nextReset = new Date(now.getTime() + windowMs);

  if (now.getTime() - lastDbPruneAt >= DB_PRUNE_INTERVAL_MS) {
    void pruneExpiredPersistentRateLimits(now).catch(() => {});
  }

  const rows = await db.$queryRaw<Array<{ count: number; resetAt: Date }>>`
    INSERT INTO "rate_limits" ("key", "count", "resetAt", "updatedAt")
    VALUES (${key}, 1, ${nextReset}, ${now})
    ON CONFLICT ("key") DO UPDATE
    SET
      "count" = CASE
        WHEN "rate_limits"."resetAt" <= ${now} THEN 1
        ELSE "rate_limits"."count" + 1
      END,
      "resetAt" = CASE
        WHEN "rate_limits"."resetAt" <= ${now} THEN ${nextReset}
        ELSE "rate_limits"."resetAt"
      END,
      "updatedAt" = ${now}
    RETURNING "count", "resetAt";
  `;

  const row = rows[0];
  if (!row || row.count <= maxRequests) {
    return {
      allowed: true,
      remaining: Math.max(0, maxRequests - (row?.count ?? 1)),
      retryAfterSeconds: 0,
    };
  }

  return {
    allowed: false,
    remaining: 0,
    retryAfterSeconds: Math.max(
      1,
      Math.ceil((new Date(row.resetAt).getTime() - now.getTime()) / 1000)
    ),
  };
}

/**
 * Extracts client IP safely.
 * On Vercel (`VERCEL=1`), trusts Vercel-injected `x-real-ip` / `x-vercel-forwarded-for`
 * before `x-forwarded-for`. Outside Vercel, only trusts proxy headers when `TRUST_PROXY=true`.
 */
export function getClientIp(req: NextRequest): string {
  const isVercel = process.env.VERCEL === "1" && process.env.TRUST_PROXY !== "false";
  const trustProxy = process.env.TRUST_PROXY === "true";

  if (isVercel) {
    const realIp = req.headers.get("x-real-ip")?.trim();
    if (realIp) return realIp;
    const vercelForwarded = req.headers.get("x-vercel-forwarded-for");
    if (vercelForwarded) {
      const first = vercelForwarded.split(",")[0]?.trim();
      if (first) return first;
    }
  }

  if (isVercel || trustProxy) {
    const realIp = req.headers.get("x-real-ip")?.trim();
    if (realIp) return realIp;
    const forwarded = req.headers.get("x-forwarded-for");
    if (forwarded) {
      const first = forwarded.split(",")[0]?.trim();
      if (first) return first;
    }
  }
  return "direct";
}

export function resetRateLimitsForTests(): void {
  buckets.clear();
}

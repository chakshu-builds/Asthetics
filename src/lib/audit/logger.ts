import { db } from "@/lib/db";
import type { AdminSessionUser } from "@/lib/auth/session";
import type { Prisma } from "@prisma/client";

const SENSITIVE_KEY_PATTERN =
  /password|token|secret|hash|authorization|cookie|credential/i;

function sanitizeValue(value: unknown): unknown {
  if (value === null || value === undefined) return value;
  if (Array.isArray(value)) {
    return value.map(sanitizeValue);
  }
  if (typeof value === "object") {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      if (SENSITIVE_KEY_PATTERN.test(k)) {
        out[k] = "[REDACTED]";
      } else {
        out[k] = sanitizeValue(v);
      }
    }
    return out;
  }
  return value;
}

export async function recordAuditLog(params: {
  actor: Pick<AdminSessionUser, "id" | "email" | "role">;
  action: string;
  targetType: string;
  targetId: string;
  metadata?: Record<string, unknown>;
}): Promise<void> {
  const sanitized = params.metadata
    ? (sanitizeValue(params.metadata) as Prisma.InputJsonValue)
    : undefined;

  await db.auditLog.create({
    data: {
      actorId: params.actor.id,
      actorEmail: params.actor.email,
      actorRole: params.actor.role,
      action: params.action,
      targetType: params.targetType,
      targetId: params.targetId,
      ...(sanitized !== undefined ? { metadata: sanitized } : {}),
    },
  });
}

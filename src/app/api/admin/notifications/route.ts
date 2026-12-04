import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/lib/db";
import { requireAdminSession } from "@/lib/auth/session";
import { handleAdminApiError } from "@/lib/auth/http";
import { recordAuditLog } from "@/lib/audit/logger";
import {
  processNotificationOutbox,
  retryOutboxNotification,
} from "@/lib/notifications/outbox";
import { buildError } from "@/lib/schemas/dining";
import { readJsonBodyWithLimit, RequestBodyError } from "@/lib/security/http";
import type { NotificationStatus, Prisma } from "@prisma/client";

export const dynamic = "force-dynamic";

const NotificationQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(25),
  status: z
    .enum(["PENDING", "PROCESSING", "SENT", "FAILED", "CANCELLED"])
    .optional(),
});

const NotificationActionSchema = z.object({
  action: z.enum(["process", "retry"]),
  notificationId: z.string().min(1).optional(),
});

export async function GET(req: NextRequest) {
  try {
    await requireAdminSession(req);
    const parsed = NotificationQuerySchema.safeParse(
      Object.fromEntries(req.nextUrl.searchParams)
    );
    if (!parsed.success) {
      return NextResponse.json(
        buildError("Invalid query parameters", "VALIDATION_ERROR", parsed.error.flatten()),
        { status: 400 }
      );
    }

    const { page, pageSize, status } = parsed.data;
    const where: Prisma.NotificationOutboxWhereInput = status
      ? { status: status as NotificationStatus }
      : {};

    const [total, items, grouped] = await Promise.all([
      db.notificationOutbox.count({ where }),
      db.notificationOutbox.findMany({
        where,
        orderBy: { createdAt: "desc" },
        skip: (page - 1) * pageSize,
        take: pageSize,
        select: {
          id: true,
          reservationId: true,
          type: true,
          recipientEmail: true,
          subject: true,
          status: true,
          providerName: true,
          providerMessageId: true,
          attempts: true,
          maxAttempts: true,
          nextAttemptAt: true,
          lastError: true,
          sentAt: true,
          createdAt: true,
        },
      }),
      db.notificationOutbox.groupBy({
        by: ["status"],
        _count: { _all: true },
      }),
    ]);

    const summary = {
      PENDING: 0,
      PROCESSING: 0,
      SENT: 0,
      FAILED: 0,
      CANCELLED: 0,
    };
    for (const g of grouped) {
      summary[g.status] = g._count._all;
    }

    return NextResponse.json({
      data: items,
      summary,
      pagination: {
        page,
        pageSize,
        total,
        totalPages: Math.max(1, Math.ceil(total / pageSize)),
      },
    });
  } catch (err) {
    return handleAdminApiError(err, "/api/admin/notifications GET");
  }
}

export async function POST(req: NextRequest) {
  try {
    const actor = await requireAdminSession(req, ["ADMIN"]);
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

    const parsed = NotificationActionSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        buildError("Validation failed", "VALIDATION_ERROR", parsed.error.flatten()),
        { status: 400 }
      );
    }

    if (parsed.data.action === "retry") {
      if (!parsed.data.notificationId) {
        return NextResponse.json(
          buildError("notificationId is required for retry.", "VALIDATION_ERROR"),
          { status: 400 }
        );
      }
      const updated = await retryOutboxNotification(parsed.data.notificationId);
      const result = await processNotificationOutbox({ batchSize: 10 });
      await recordAuditLog({
        actor,
        action: "NOTIFICATION_RETRIED",
        targetType: "NotificationOutbox",
        targetId: updated.id,
        metadata: { type: updated.type, result },
      });
      return NextResponse.json({ data: { retried: updated.id, result } });
    }

    const result = await processNotificationOutbox({ batchSize: 25 });
    await recordAuditLog({
      actor,
      action: "NOTIFICATION_OUTBOX_PROCESSED",
      targetType: "NotificationOutbox",
      targetId: "batch",
      metadata: { ...result },
    });

    return NextResponse.json({ data: result });
  } catch (err) {
    return handleAdminApiError(err, "/api/admin/notifications POST");
  }
}

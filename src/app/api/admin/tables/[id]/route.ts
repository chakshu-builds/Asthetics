import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireAdminSession } from "@/lib/auth/session";
import { handleAdminApiError } from "@/lib/auth/http";
import { recordAuditLog } from "@/lib/audit/logger";
import {
  formatZonedDate,
  getLiveRestaurantConfig,
  getZonedDayOfWeek,
} from "@/lib/config/restaurant";
import { OCCUPYING_RESERVATION_STATUSES } from "@/lib/reservations/availability";
import { AdminTableMutationSchema } from "@/lib/schemas/admin";
import { buildError, TableIdParamSchema } from "@/lib/schemas/dining";

export const dynamic = "force-dynamic";

export async function PATCH(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id: rawId } = await params;
    const idParsed = TableIdParamSchema.safeParse({ id: rawId });
    if (!idParsed.success) {
      return NextResponse.json(
        buildError("Invalid table ID", "VALIDATION_ERROR"),
        { status: 400 }
      );
    }
    const tableId = idParsed.data.id;

    let body: unknown;
    try {
      body = await req.json();
    } catch {
      return NextResponse.json(
        buildError("Invalid JSON request body", "INVALID_JSON"),
        { status: 400 }
      );
    }

    const parsed = AdminTableMutationSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        buildError("Validation failed", "VALIDATION_ERROR", parsed.error.flatten()),
        { status: 400 }
      );
    }

    const data = parsed.data;
    // Deactivating/activating tables requires ADMIN role
    const actor = await requireAdminSession(
      req,
      data.action === "setActive" ? ["ADMIN"] : ["ADMIN", "STAFF"]
    );

    const config = await getLiveRestaurantConfig();
    const now = new Date();

    if (data.action === "setActive") {
      if (typeof data.isActive !== "boolean") {
        return NextResponse.json(
          buildError("isActive boolean is required.", "VALIDATION_ERROR"),
          { status: 400 }
        );
      }

      // Prevent deactivating a table with upcoming active reservations
      if (!data.isActive) {
        const upcoming = await db.reservation.findMany({
          where: {
            tableId,
            status: { in: [...OCCUPYING_RESERVATION_STATUSES] },
            endsAt: { gt: now },
          },
          select: { bookingReference: true, startsAt: true },
          take: 5,
        });

        if (upcoming.length > 0) {
          return NextResponse.json(
            buildError(
              `Cannot deactivate Table ${String(tableId).padStart(2, "0")}: ${upcoming.length} active reservation(s) exist (${upcoming.map((u) => u.bookingReference).join(", ")}). Reschedule or cancel them first.`,
              "ACTIVE_RESERVATIONS_CONFLICT",
              { conflicts: upcoming }
            ),
            { status: 409 }
          );
        }
      }

      const updated = await db.table.update({
        where: { id: tableId },
        data: { isActive: data.isActive },
      });

      await recordAuditLog({
        actor,
        action: "TABLE_STATUS_CHANGED",
        targetType: "Table",
        targetId: updated.displayNumber,
        metadata: { isActive: updated.isActive },
      });

      return NextResponse.json({ data: updated });
    }

    const dayOfWeek = data.dayOfWeek ?? -1;

    if (data.action === "blockDay") {
      // Check upcoming active reservations on that dayOfWeek (or any future day if -1)
      const upcoming = await db.reservation.findMany({
        where: {
          tableId,
          status: { in: [...OCCUPYING_RESERVATION_STATUSES] },
          endsAt: { gt: now },
        },
        select: { bookingReference: true, startsAt: true },
      });

      const conflicting = upcoming.filter((r) => {
        if (dayOfWeek === -1) return true;
        const localDate = formatZonedDate(r.startsAt, config.timezone);
        return getZonedDayOfWeek(localDate, config.timezone) === dayOfWeek;
      });

      if (conflicting.length > 0) {
        return NextResponse.json(
          buildError(
            `Cannot block Table ${String(tableId).padStart(2, "0")}: ${conflicting.length} active reservation(s) exist (${conflicting.map((c) => c.bookingReference).join(", ")}). Reschedule or cancel them first.`,
            "ACTIVE_RESERVATIONS_CONFLICT",
            { conflicts: conflicting }
          ),
          { status: 409 }
        );
      }

      const rule = await db.tableAvailabilityRule.upsert({
        where: { tableId_dayOfWeek: { tableId, dayOfWeek } },
        create: {
          tableId,
          dayOfWeek,
          isBlocked: true,
          notes: data.notes || "Blocked by staff",
        },
        update: {
          isBlocked: true,
          notes: data.notes || "Blocked by staff",
        },
      });

      await recordAuditLog({
        actor,
        action: "TABLE_BLOCKED",
        targetType: "Table",
        targetId: `T${String(tableId).padStart(2, "0")}`,
        metadata: { dayOfWeek, notes: rule.notes },
      });

      return NextResponse.json({ data: rule });
    }

    // unblockDay
    await db.tableAvailabilityRule.deleteMany({
      where: { tableId, dayOfWeek },
    });

    await recordAuditLog({
      actor,
      action: "TABLE_UNBLOCKED",
      targetType: "Table",
      targetId: `T${String(tableId).padStart(2, "0")}`,
      metadata: { dayOfWeek },
    });

    return NextResponse.json({ data: { tableId, dayOfWeek, unblocked: true } });
  } catch (err) {
    return handleAdminApiError(err, "/api/admin/tables/[id] PATCH");
  }
}

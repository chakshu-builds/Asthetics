import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireAdminSession } from "@/lib/auth/session";
import { handleAdminApiError } from "@/lib/auth/http";
import { recordAuditLog } from "@/lib/audit/logger";
import {
  formatZonedDate,
  formatZonedTime,
  getLiveRestaurantConfig,
  zonedDateTimeToUtc,
} from "@/lib/config/restaurant";
import { createReservation } from "@/lib/reservations/service";
import {
  AdminCreateReservationSchema,
  AdminReservationQuerySchema,
} from "@/lib/schemas/admin";
import { buildError } from "@/lib/schemas/dining";
import { readJsonBodyWithLimit, RequestBodyError } from "@/lib/security/http";
import type { Prisma } from "@prisma/client";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  try {
    await requireAdminSession(req);
    const parsed = AdminReservationQuerySchema.safeParse(
      Object.fromEntries(req.nextUrl.searchParams)
    );
    if (!parsed.success) {
      return NextResponse.json(
        buildError("Invalid query parameters", "VALIDATION_ERROR", parsed.error.flatten()),
        { status: 400 }
      );
    }

    const { page, pageSize, search, date, zone, tableId, status, source } =
      parsed.data;
    const config = await getLiveRestaurantConfig();

    const where: Prisma.ReservationWhereInput = {};
    if (status) where.status = status;
    if (source) where.source = source;
    if (tableId) where.tableId = tableId;
    if (zone) where.table = { zone: { slug: zone } };

    if (date) {
      const startUtc = zonedDateTimeToUtc(date, "00:00", config.timezone);
      const endUtc = new Date(startUtc.getTime() + 86_400_000);
      where.startsAt = { gte: startUtc, lt: endUtc };
    }

    if (search) {
      where.OR = [
        { bookingReference: { contains: search.toUpperCase(), mode: "insensitive" } },
        { customer: { email: { contains: search, mode: "insensitive" } } },
        { customer: { firstName: { contains: search, mode: "insensitive" } } },
        { customer: { lastName: { contains: search, mode: "insensitive" } } },
        { customer: { phone: { contains: search, mode: "insensitive" } } },
      ];
    }

    const [total, rows] = await Promise.all([
      db.reservation.count({ where }),
      db.reservation.findMany({
        where,
        orderBy: [{ startsAt: "asc" }, { createdAt: "desc" }],
        skip: (page - 1) * pageSize,
        take: pageSize,
        include: {
          table: {
            select: {
              id: true,
              displayNumber: true,
              capacity: true,
              zone: { select: { slug: true, displayName: true } },
            },
          },
          customer: {
            select: {
              id: true,
              firstName: true,
              lastName: true,
              email: true,
              phone: true,
            },
          },
        },
      }),
    ]);

    const data = rows.map((r) => ({
      id: r.id,
      bookingReference: r.bookingReference,
      status: r.status,
      source: r.source,
      tableId: r.tableId,
      tableNumber: r.table.displayNumber,
      zone: r.table.zone.slug,
      zoneName: r.table.zone.displayName,
      seatCodePreference: r.seatCodePreference,
      guests: r.guestCount,
      date: formatZonedDate(r.startsAt, config.timezone),
      time: formatZonedTime(r.startsAt, config.timezone),
      startsAt: r.startsAt.toISOString(),
      endsAt: r.endsAt.toISOString(),
      specialRequests: r.specialRequests,
      internalNotes: r.internalNotes,
      cancellationReason: r.cancellationReason,
      arrivedAt: r.arrivedAt?.toISOString() ?? null,
      completedAt: r.completedAt?.toISOString() ?? null,
      cancelledAt: r.cancelledAt?.toISOString() ?? null,
      createdAt: r.createdAt.toISOString(),
      customer: r.customer
        ? {
            id: r.customer.id,
            name: [r.customer.firstName, r.customer.lastName].filter(Boolean).join(" ") || "Guest",
            email: r.customer.email,
            phone: r.customer.phone,
          }
        : null,
    }));

    return NextResponse.json({
      data,
      pagination: {
        page,
        pageSize,
        total,
        totalPages: Math.max(1, Math.ceil(total / pageSize)),
      },
    });
  } catch (err) {
    return handleAdminApiError(err, "/api/admin/reservations GET");
  }
}

export async function POST(req: NextRequest) {
  try {
    const actor = await requireAdminSession(req);
    let body: unknown;
    try {
      body = await readJsonBodyWithLimit(req, 16_384);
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

    const parsed = AdminCreateReservationSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        buildError("Validation failed", "VALIDATION_ERROR", parsed.error.flatten()),
        { status: 400 }
      );
    }

    const confirmation = await createReservation({
      ...parsed.data,
      skipLeadTimeCheck: parsed.data.skipLeadTimeCheck,
    });

    await recordAuditLog({
      actor,
      action: "RESERVATION_CREATED_ADMIN",
      targetType: "Reservation",
      targetId: confirmation.bookingReference,
      metadata: {
        tableId: confirmation.tableId,
        date: confirmation.date,
        time: confirmation.time,
        guests: confirmation.guests,
        source: confirmation.source,
      },
    });

    return NextResponse.json({ data: confirmation }, { status: 201 });
  } catch (err) {
    return handleAdminApiError(err, "/api/admin/reservations POST");
  }
}

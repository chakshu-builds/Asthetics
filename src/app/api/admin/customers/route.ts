import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireAdminSession } from "@/lib/auth/session";
import { handleAdminApiError } from "@/lib/auth/http";
import {
  formatZonedDate,
  formatZonedTime,
  getLiveRestaurantConfig,
} from "@/lib/config/restaurant";
import { AdminCustomerQuerySchema } from "@/lib/schemas/admin";
import { buildError } from "@/lib/schemas/dining";
import type { Prisma } from "@prisma/client";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  try {
    await requireAdminSession(req);
    const parsed = AdminCustomerQuerySchema.safeParse(
      Object.fromEntries(req.nextUrl.searchParams)
    );
    if (!parsed.success) {
      return NextResponse.json(
        buildError("Invalid query parameters", "VALIDATION_ERROR", parsed.error.flatten()),
        { status: 400 }
      );
    }

    const { page, pageSize, search } = parsed.data;
    const config = await getLiveRestaurantConfig();

    const where: Prisma.CustomerWhereInput = search
      ? {
          OR: [
            { email: { contains: search, mode: "insensitive" } },
            { firstName: { contains: search, mode: "insensitive" } },
            { lastName: { contains: search, mode: "insensitive" } },
            { phone: { contains: search, mode: "insensitive" } },
          ],
        }
      : {};

    const [total, customers] = await Promise.all([
      db.customer.count({ where }),
      db.customer.findMany({
        where,
        orderBy: { createdAt: "desc" },
        skip: (page - 1) * pageSize,
        take: pageSize,
        include: {
          _count: { select: { reservations: true } },
          reservations: {
            orderBy: { startsAt: "desc" },
            take: 5,
            select: {
              bookingReference: true,
              status: true,
              guestCount: true,
              startsAt: true,
              table: { select: { displayNumber: true } },
            },
          },
        },
      }),
    ]);

    const data = customers.map((c) => ({
      id: c.id,
      name: [c.firstName, c.lastName].filter(Boolean).join(" ") || "Guest",
      email: c.email,
      phone: c.phone,
      totalReservations: c._count.reservations,
      createdAt: c.createdAt.toISOString(),
      recentReservations: c.reservations.map((r) => ({
        bookingReference: r.bookingReference,
        status: r.status,
        guests: r.guestCount,
        tableNumber: r.table.displayNumber,
        date: formatZonedDate(r.startsAt, config.timezone),
        time: formatZonedTime(r.startsAt, config.timezone),
      })),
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
    return handleAdminApiError(err, "/api/admin/customers GET");
  }
}

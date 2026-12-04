import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireAdminSession } from "@/lib/auth/session";
import { handleAdminApiError } from "@/lib/auth/http";
import { recordAuditLog } from "@/lib/audit/logger";
import {
  getLiveRestaurantConfig,
  parseTimeToMinutes,
} from "@/lib/config/restaurant";
import { AdminConfigUpdateSchema } from "@/lib/schemas/admin";
import { buildError } from "@/lib/schemas/dining";
import { readJsonBodyWithLimit, RequestBodyError } from "@/lib/security/http";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  try {
    await requireAdminSession(req);
    const [settings, operatingHours, holidays] = await Promise.all([
      getLiveRestaurantConfig(),
      db.operatingHours.findMany({ orderBy: { dayOfWeek: "asc" } }),
      db.specialHoliday.findMany({ orderBy: { date: "asc" } }),
    ]);

    return NextResponse.json({
      data: {
        settings,
        operatingHours,
        holidays,
      },
    });
  } catch (err) {
    return handleAdminApiError(err, "/api/admin/config GET");
  }
}

export async function PATCH(req: NextRequest) {
  try {
    const actor = await requireAdminSession(req, ["ADMIN"]);

    let body: unknown;
    try {
      body = await readJsonBodyWithLimit(req, 32_768);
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

    const parsed = AdminConfigUpdateSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        buildError("Validation failed", "VALIDATION_ERROR", parsed.error.flatten()),
        { status: 400 }
      );
    }

    const { settings, operatingHours, upsertHoliday, deleteHolidayDate } =
      parsed.data;

    if (operatingHours) {
      for (const oh of operatingHours) {
        if (!oh.isClosed && parseTimeToMinutes(oh.closeTime) <= parseTimeToMinutes(oh.openTime)) {
          return NextResponse.json(
            buildError(
              `Closing time must be after opening time for day ${oh.dayOfWeek}.`,
              "INVALID_OPERATING_HOURS"
            ),
            { status: 400 }
          );
        }
      }
    }

    if (upsertHoliday && !upsertHoliday.isClosed) {
      if (!upsertHoliday.openTime || !upsertHoliday.closeTime) {
        return NextResponse.json(
          buildError(
            "openTime and closeTime are required for open special holidays.",
            "VALIDATION_ERROR"
          ),
          { status: 400 }
        );
      }
      if (
        parseTimeToMinutes(upsertHoliday.closeTime) <=
        parseTimeToMinutes(upsertHoliday.openTime)
      ) {
        return NextResponse.json(
          buildError(
            "Holiday closing time must be after opening time.",
            "INVALID_OPERATING_HOURS"
          ),
          { status: 400 }
        );
      }
    }

    if (settings) {
      const current = await getLiveRestaurantConfig();
      await db.restaurantSettings.upsert({
        where: { id: 1 },
        create: {
          id: 1,
          timezone: settings.timezone ?? current.timezone,
          durationMinutes: settings.durationMinutes ?? current.durationMinutes,
          slotIntervalMinutes:
            settings.slotIntervalMinutes ?? current.slotIntervalMinutes,
          minLeadMinutes: settings.minLeadMinutes ?? current.minLeadMinutes,
          maxAdvanceDays: settings.maxAdvanceDays ?? current.maxAdvanceDays,
        },
        update: settings,
      });

      await recordAuditLog({
        actor,
        action: "CONFIG_UPDATED",
        targetType: "RestaurantSettings",
        targetId: "1",
        metadata: settings as Record<string, unknown>,
      });
    }

    if (operatingHours) {
      for (const oh of operatingHours) {
        await db.operatingHours.upsert({
          where: { dayOfWeek: oh.dayOfWeek },
          create: oh,
          update: oh,
        });
      }
      await recordAuditLog({
        actor,
        action: "OPERATING_HOURS_UPDATED",
        targetType: "OperatingHours",
        targetId: "weekly",
        metadata: { daysUpdated: operatingHours.map((o) => o.dayOfWeek) },
      });
    }

    if (upsertHoliday) {
      await db.specialHoliday.upsert({
        where: { date: upsertHoliday.date },
        create: {
          date: upsertHoliday.date,
          name: upsertHoliday.name,
          isClosed: upsertHoliday.isClosed,
          openTime: upsertHoliday.isClosed ? null : upsertHoliday.openTime ?? null,
          closeTime: upsertHoliday.isClosed ? null : upsertHoliday.closeTime ?? null,
        },
        update: {
          name: upsertHoliday.name,
          isClosed: upsertHoliday.isClosed,
          openTime: upsertHoliday.isClosed ? null : upsertHoliday.openTime ?? null,
          closeTime: upsertHoliday.isClosed ? null : upsertHoliday.closeTime ?? null,
        },
      });
      await recordAuditLog({
        actor,
        action: "HOLIDAY_UPDATED",
        targetType: "SpecialHoliday",
        targetId: upsertHoliday.date,
        metadata: { name: upsertHoliday.name, isClosed: upsertHoliday.isClosed },
      });
    }

    if (deleteHolidayDate) {
      await db.specialHoliday.deleteMany({
        where: { date: deleteHolidayDate },
      });
      await recordAuditLog({
        actor,
        action: "HOLIDAY_DELETED",
        targetType: "SpecialHoliday",
        targetId: deleteHolidayDate,
      });
    }

    const [updatedSettings, updatedHours, updatedHolidays] = await Promise.all([
      getLiveRestaurantConfig(),
      db.operatingHours.findMany({ orderBy: { dayOfWeek: "asc" } }),
      db.specialHoliday.findMany({ orderBy: { date: "asc" } }),
    ]);

    return NextResponse.json({
      data: {
        settings: updatedSettings,
        operatingHours: updatedHours,
        holidays: updatedHolidays,
      },
    });
  } catch (err) {
    return handleAdminApiError(err, "/api/admin/config PATCH");
  }
}

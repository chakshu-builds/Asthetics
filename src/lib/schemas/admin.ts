import { z } from "zod";
import {
  GuestCountSchema,
  IsoDateSchema,
  TableNumberIdSchema,
  Time24hSchema,
} from "./reservation";
import { SeatCodeSchema, SeatZoneSchema } from "./dining";

export const AdminLoginSchema = z.object({
  email: z.string().trim().toLowerCase().email("Valid email is required"),
  password: z.string().min(1, "Password is required").max(200),
});

export const ReservationStatusSchema = z.enum([
  "PENDING",
  "CONFIRMED",
  "SEATED",
  "COMPLETED",
  "NO_SHOW",
  "CANCELLED",
]);

export const ReservationSourceSchema = z.enum(["ONLINE", "PHONE", "WALK_IN"]);

export const AdminReservationQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
  search: z.string().trim().max(120).optional(),
  date: IsoDateSchema.optional(),
  zone: SeatZoneSchema.optional(),
  tableId: TableNumberIdSchema.optional(),
  status: ReservationStatusSchema.optional(),
  source: ReservationSourceSchema.optional(),
});

export const AdminCreateReservationSchema = z.object({
  tableId: TableNumberIdSchema,
  seatCode: SeatCodeSchema.optional(),
  date: IsoDateSchema,
  time: Time24hSchema,
  guests: GuestCountSchema,
  source: ReservationSourceSchema.default("PHONE"),
  firstName: z.string().trim().min(1).max(80),
  lastName: z.string().trim().min(1).max(80),
  email: z.string().trim().toLowerCase().email().max(160),
  phone: z.string().trim().max(32).optional().or(z.literal("")),
  specialRequests: z.string().trim().max(400).optional(),
  internalNotes: z.string().trim().max(500).optional(),
  skipLeadTimeCheck: z.boolean().default(true),
});

export const AdminUpdateReservationSchema = z.object({
  action: z.enum(["reschedule", "status"]),
  // Reschedule fields
  tableId: TableNumberIdSchema.optional(),
  date: IsoDateSchema.optional(),
  time: Time24hSchema.optional(),
  guests: GuestCountSchema.optional(),
  seatCode: SeatCodeSchema.nullable().optional(),
  internalNotes: z.string().trim().max(500).optional(),
  // Status fields
  status: ReservationStatusSchema.optional(),
  cancellationReason: z.string().trim().max(300).optional(),
});

export const AdminTableMutationSchema = z.object({
  action: z.enum(["setActive", "blockDay", "unblockDay"]),
  isActive: z.boolean().optional(),
  dayOfWeek: z.coerce.number().int().min(-1).max(6).optional(),
  notes: z.string().trim().max(240).optional(),
});

export const AdminConfigUpdateSchema = z.object({
  settings: z
    .object({
      timezone: z
        .string()
        .trim()
        .refine((tz) => {
          try {
            Intl.DateTimeFormat(undefined, { timeZone: tz });
            return true;
          } catch {
            return false;
          }
        }, "Invalid IANA timezone")
        .optional(),
      durationMinutes: z.coerce.number().int().min(30).max(360).optional(),
      slotIntervalMinutes: z.coerce.number().int().min(15).max(120).optional(),
      minLeadMinutes: z.coerce.number().int().min(0).max(1440).optional(),
      maxAdvanceDays: z.coerce.number().int().min(1).max(365).optional(),
    })
    .optional(),
  operatingHours: z
    .array(
      z.object({
        dayOfWeek: z.coerce.number().int().min(0).max(6),
        openTime: Time24hSchema,
        closeTime: Time24hSchema,
        isClosed: z.boolean(),
      })
    )
    .optional(),
  upsertHoliday: z
    .object({
      date: IsoDateSchema,
      name: z.string().trim().min(1).max(120),
      isClosed: z.boolean().default(true),
      openTime: Time24hSchema.nullable().optional(),
      closeTime: Time24hSchema.nullable().optional(),
    })
    .optional(),
  deleteHolidayDate: IsoDateSchema.optional(),
});

export const AdminCustomerQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
  search: z.string().trim().max(120).optional(),
});

export const AdminAuditQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(30),
  action: z.string().trim().max(80).optional(),
});

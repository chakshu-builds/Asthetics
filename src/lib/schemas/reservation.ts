import { z } from "zod";
import { SeatCodeSchema, SeatZoneSchema } from "./dining";

export const IsoDateSchema = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, "date must be in YYYY-MM-DD format");

export const Time24hSchema = z
  .string()
  .regex(/^([01]\d|2[0-3]):[0-5]\d$/, "time must be in HH:mm 24-hour format");

export const GuestCountSchema = z.coerce
  .number()
  .int("guests must be a whole number")
  .min(1, "At least 1 guest is required")
  .max(4, "Maximum 4 guests per table");

export const TableNumberIdSchema = z.coerce
  .number()
  .int("tableId must be a whole number")
  .min(1, "tableId must be between 1 and 36")
  .max(36, "tableId must be between 1 and 36");

export const AvailabilityQuerySchema = z.object({
  date: IsoDateSchema,
  time: Time24hSchema,
  guests: GuestCountSchema.default(2),
  zone: SeatZoneSchema.optional(),
});

export const CreateReservationSchema = z.object({
  tableId: TableNumberIdSchema,
  seatCode: SeatCodeSchema.optional(),
  date: IsoDateSchema,
  time: Time24hSchema,
  guests: GuestCountSchema,
  firstName: z
    .string()
    .trim()
    .min(1, "First name is required")
    .max(80, "First name is too long"),
  lastName: z
    .string()
    .trim()
    .min(1, "Last name is required")
    .max(80, "Last name is too long"),
  email: z
    .string()
    .trim()
    .toLowerCase()
    .email("Please enter a valid email address")
    .max(160, "Email is too long"),
  phone: z
    .string()
    .trim()
    .max(32, "Phone number is too long")
    .regex(/^[+\d\s().-]*$/, "Phone number contains invalid characters")
    .optional()
    .or(z.literal("")),
  specialRequests: z
    .string()
    .trim()
    .max(400, "Special requests must be under 400 characters")
    .optional(),
  idempotencyKey: z
    .string()
    .trim()
    .min(8, "idempotencyKey must be at least 8 characters")
    .max(128, "idempotencyKey is too long")
    .optional(),
  /** Optional bot honeypot field; must remain empty for legitimate submissions */
  website: z.string().max(200).optional(),
});

export const BookingReferenceSchema = z
  .string()
  .trim()
  .toUpperCase()
  .regex(/^AST-[A-Z0-9]{6}$/, "Invalid booking reference format (expected AST-XXXXXX)");

export const CancellationTokenSchema = z
  .string()
  .trim()
  .min(24, "Invalid cancellation token")
  .max(128, "Invalid cancellation token");

export const LookupReservationSchema = z.object({
  bookingReference: BookingReferenceSchema,
  cancellationToken: CancellationTokenSchema,
});

export const CancelReservationSchema = z.object({
  bookingReference: BookingReferenceSchema,
  cancellationToken: CancellationTokenSchema,
});

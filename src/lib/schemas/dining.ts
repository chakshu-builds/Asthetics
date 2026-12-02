/**
 * Zod validation schemas for dining API query parameters and response shapes.
 */
import { z } from "zod";

// ─── Shared primitives ────────────────────────────────────────────────────────

export const SeatZoneSchema = z.enum([
  "Window",
  "Dining",
  "Terrace",
  "Sunset",
]);

export const TableIdSchema = z
  .string()
  .regex(/^\d+$/, "tableId must be a positive integer")
  .transform(Number)
  .pipe(z.number().int().min(1).max(36));

export const SeatCodeSchema = z
  .string()
  .regex(/^T\d{2}-S\d{2}$/, "seatCode must match T##-S## format");

// ─── Query parameter schemas ───────────────────────────────────────────────────

export const ZoneQuerySchema = z.object({
  zone: SeatZoneSchema.optional(),
});

export const TableQuerySchema = z.object({
  zone: SeatZoneSchema.optional(),
  active: z
    .string()
    .optional()
    .transform((v) => (v === undefined ? undefined : v !== "false")),
});

export const SeatQuerySchema = z.object({
  tableId: z
    .string()
    .regex(/^\d+$/, "tableId must be a positive integer")
    .transform(Number)
    .pipe(z.number().int().min(1).max(36))
    .optional(),
});

export const TableIdParamSchema = z.object({
  id: z
    .string()
    .regex(/^\d+$/, "id must be a positive integer")
    .transform(Number)
    .pipe(z.number().int().min(1).max(36)),
});

// ─── Error response shape ─────────────────────────────────────────────────────

export interface ApiError {
  error: string;
  code: string;
  details?: unknown;
}

export function buildError(
  error: string,
  code: string,
  details?: unknown
): ApiError {
  return { error, code, ...(details !== undefined ? { details } : {}) };
}

import { NextResponse } from "next/server";
import { AuthError } from "./session";
import { ReservationError } from "@/lib/reservations/service";
import { buildError } from "@/lib/schemas/dining";

export function handleAdminApiError(err: unknown, context: string) {
  if (err instanceof AuthError) {
    return NextResponse.json(buildError(err.message, err.code), {
      status: err.statusCode,
    });
  }
  if (err instanceof ReservationError) {
    return NextResponse.json(buildError(err.message, err.code), {
      status: err.statusCode,
    });
  }
  console.error(`[${context}] unexpected error`);
  return NextResponse.json(
    buildError("An internal server error occurred.", "INTERNAL_ERROR"),
    { status: 500 }
  );
}

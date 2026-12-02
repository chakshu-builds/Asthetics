-- Update partial GiST exclusion constraint to also protect SEATED reservations
-- (run in separate migration transaction after ReservationStatus enum values are committed)
ALTER TABLE "reservations" DROP CONSTRAINT IF EXISTS "reservations_no_overlapping_active_table_excl";

ALTER TABLE "reservations"
ADD CONSTRAINT "reservations_no_overlapping_active_table_excl"
EXCLUDE USING gist (
  "tableId" WITH =,
  tsrange("startsAt", "endsAt", '[)') WITH &&
)
WHERE ("status" IN ('PENDING', 'CONFIRMED', 'SEATED'));

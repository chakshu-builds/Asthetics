-- Enable btree_gist for scalar + range GiST exclusion constraints
CREATE EXTENSION IF NOT EXISTS btree_gist;

-- DropIndex
DROP INDEX "reservations_cancellationToken_key";

-- AlterTable
ALTER TABLE "reservations" DROP COLUMN "cancellationToken",
ADD COLUMN     "bookingReference" TEXT NOT NULL,
ADD COLUMN     "cancellationTokenHash" TEXT,
ADD COLUMN     "cancelledAt" TIMESTAMP(3),
ADD COLUMN     "idempotencyKey" TEXT,
ADD COLUMN     "seatCodePreference" TEXT;

-- CreateIndex
CREATE UNIQUE INDEX "reservations_bookingReference_key" ON "reservations"("bookingReference");

-- CreateIndex
CREATE UNIQUE INDEX "reservations_cancellationTokenHash_key" ON "reservations"("cancellationTokenHash");

-- CreateIndex
CREATE UNIQUE INDEX "reservations_idempotencyKey_key" ON "reservations"("idempotencyKey");

-- Ensure reservation intervals are always strictly positive
ALTER TABLE "reservations"
ADD CONSTRAINT "reservations_valid_interval_check"
CHECK ("endsAt" > "startsAt");

-- PostgreSQL-level double-booking prevention:
-- Reject overlapping [startsAt, endsAt) intervals for the same tableId
-- when status is active (PENDING or CONFIRMED). Adjacent intervals [a, b) and [b, c) are allowed.
ALTER TABLE "reservations"
ADD CONSTRAINT "reservations_no_overlapping_active_table_excl"
EXCLUDE USING gist (
  "tableId" WITH =,
  tsrange("startsAt", "endsAt", '[)') WITH &&
)
WHERE ("status" IN ('PENDING', 'CONFIRMED'));

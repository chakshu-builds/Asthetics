import type { Metadata } from 'next';
import Link from 'next/link';
import { db } from '@/lib/db';
import {
  formatZonedDate,
  formatZonedTime,
  getLiveRestaurantConfig,
} from '@/lib/config/restaurant';
import { verifyReservationManageToken } from '@/lib/notifications/links';
import { ManageReservationClient } from '@/components/ui/ManageReservationClient';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'Manage Reservation',
  robots: { index: false, follow: false },
};

export default async function ManageReservationPage({
  searchParams,
}: {
  searchParams: Promise<{ ref?: string; m?: string }>;
}) {
  const { ref, m } = await searchParams;
  const bookingReference = ref?.trim().toUpperCase() ?? '';
  const manageToken = m?.trim() ?? '';

  const isValid =
    Boolean(bookingReference && manageToken) &&
    (await verifyReservationManageToken(manageToken, bookingReference));

  const record = isValid
    ? await db.reservation.findUnique({
        where: { bookingReference },
        include: {
          table: {
            select: {
              displayNumber: true,
              zone: { select: { displayName: true } },
            },
          },
        },
      })
    : null;

  const config = await getLiveRestaurantConfig();

  return (
    <main
      style={{
        minHeight: '100vh',
        background: 'radial-gradient(circle at 50% 0%, #19261f 0%, #101512 65%)',
        color: '#F2EFE7',
        fontFamily: "'Cambria', Georgia, serif",
        display: 'grid',
        placeItems: 'center',
        padding: '24px',
      }}
    >
      <section
        style={{
          width: '100%',
          maxWidth: '460px',
          padding: '32px',
          borderRadius: '16px',
          border: '1px solid rgba(242, 239, 231, 0.14)',
          background: 'rgba(16, 21, 18, 0.9)',
          backdropFilter: 'blur(24px)',
          boxShadow: '0 24px 60px rgba(0, 0, 0, 0.45)',
          display: 'grid',
          gap: '20px',
        }}
      >
        <div>
          <p
            style={{
              margin: 0,
              fontSize: '10.5px',
              letterSpacing: '0.2em',
              textTransform: 'uppercase',
              color: '#B8A68A',
            }}
          >
            THE ASTHETICS · RESERVATION MANAGEMENT
          </p>
          <h1
            style={{
              margin: '8px 0 0',
              fontFamily: "'Cambria', Georgia, serif",
              fontSize: '28px',
              fontWeight: 400,
            }}
          >
            {record ? `Booking ${record.bookingReference}` : 'Reservation Link Invalid'}
          </h1>
        </div>

        {record ? (
          <>
            <div
              style={{
                padding: '16px 18px',
                borderRadius: '12px',
                border: '1px solid rgba(184, 166, 138, 0.25)',
                background: 'rgba(36, 59, 48, 0.35)',
                display: 'grid',
                gap: '6px',
                fontSize: '13.5px',
              }}
            >
              <div>
                <strong>{record.table.displayNumber}</strong> · {record.table.zone.displayName}
              </div>
              <div>
                {formatZonedDate(record.startsAt, config.timezone)} at{' '}
                {formatZonedTime(record.startsAt, config.timezone)} ({config.timezone})
              </div>
              <div>
                {record.guestCount} {record.guestCount === 1 ? 'guest' : 'guests'}
              </div>
            </div>

            <ManageReservationClient
              bookingReference={record.bookingReference}
              manageToken={manageToken}
              initialStatus={record.status}
            />
          </>
        ) : (
          <div style={{ display: 'grid', gap: '12px' }}>
            <p style={{ margin: 0, fontSize: '13.5px', color: '#949E98' }}>
              This reservation management link is invalid or has expired.
            </p>
            <Link
              href="/"
              style={{ fontSize: '12.5px', color: '#B6A183', textDecoration: 'underline' }}
            >
              Return to THE ASTHETICS
            </Link>
          </div>
        )}
      </section>
    </main>
  );
}

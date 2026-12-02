import Link from 'next/link';
import { AstheticsExperience } from '@/components/ui/AstheticsExperience';
import { getPublicSiteUrl } from '@/lib/config/siteUrl';
import { db } from '@/lib/db';

export const dynamic = 'force-dynamic';

const SCHEMA_DAYS = [
  'Sunday',
  'Monday',
  'Tuesday',
  'Wednesday',
  'Thursday',
  'Friday',
  'Saturday',
] as const;

export default async function HomePage() {
  const siteUrl = getPublicSiteUrl();
  let openingHoursSpecification: Array<{
    '@type': 'OpeningHoursSpecification';
    dayOfWeek: string;
    opens: string;
    closes: string;
  }> = [];

  try {
    const hours = await db.operatingHours.findMany({ orderBy: { dayOfWeek: 'asc' } });
    openingHoursSpecification = hours
      .filter((h) => !h.isClosed)
      .map((h) => ({
        '@type': 'OpeningHoursSpecification' as const,
        dayOfWeek: SCHEMA_DAYS[h.dayOfWeek],
        opens: h.openTime,
        closes: h.closeTime,
      }));
  } catch {
    openingHoursSpecification = [];
  }

  const jsonLd = {
    '@context': 'https://schema.org',
    '@type': 'Restaurant',
    name: 'THE ASTHETICS',
    description:
      'Coastal dining pavilion featuring 4 dining zones, 36 tables, and 144 seats with interactive 3D sightline previews and online reservations.',
    url: siteUrl,
    acceptsReservations: true,
    ...(openingHoursSpecification.length > 0 ? { openingHoursSpecification } : {}),
    potentialAction: {
      '@type': 'ReserveAction',
      target: {
        '@type': 'EntryPoint',
        urlTemplate: `${siteUrl}/reserve`,
        actionPlatform: [
          'http://schema.org/DesktopWebPlatform',
          'http://schema.org/MobileWebPlatform',
        ],
      },
      result: {
        '@type': 'FoodEstablishmentReservation',
        name: 'Table Reservation at THE ASTHETICS',
      },
    },
  };

  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }}
      />
      <AstheticsExperience />
      {/* Server-rendered semantic summary for search engines & non-WebGL clients */}
      <article className="sr-only-seo" aria-label="Restaurant overview and accessible booking">
        <h1>THE ASTHETICS — Coastal Dining Architecture</h1>
        <p>
          THE ASTHETICS is a coastal dining pavilion with 4 dining zones (Window Seating, Main
          Dining Hall, Ocean Terrace, and Sunset Deck), 36 tables, and 144 seats.
        </p>
        <p>
          <Link href="/reserve">
            Reserve a table using the accessible non-3D reservation page
          </Link>
        </p>
      </article>
    </>
  );
}

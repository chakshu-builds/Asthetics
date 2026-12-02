import type { Metadata } from 'next';
import { AccessibleReserveClient } from '@/components/ui/AccessibleReserveClient';

export const metadata: Metadata = {
  title: 'Reserve a Table',
  description:
    'Accessible, non-WebGL table reservation and live availability across all 36 tables and 4 dining zones at THE ASTHETICS.',
  alternates: {
    canonical: '/reserve',
  },
};

export default function ReservePage() {
  return <AccessibleReserveClient />;
}

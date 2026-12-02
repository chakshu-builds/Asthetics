import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { getOptionalAdminSession } from '@/lib/auth/session';
import { AdminShell } from '@/components/admin/AdminShell';
import './admin.css';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'Admin Console',
  robots: { index: false, follow: false },
};

export default async function AdminPage() {
  const session = await getOptionalAdminSession();
  if (!session) {
    redirect('/admin/login');
  }

  return (
    <main className="admin-root">
      <AdminShell user={session} />
    </main>
  );
}

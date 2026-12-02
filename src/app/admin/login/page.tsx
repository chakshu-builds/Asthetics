import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { getOptionalAdminSession } from '@/lib/auth/session';
import { AdminLoginForm } from '@/components/admin/AdminLoginForm';
import '../admin.css';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'Admin Sign In',
  robots: { index: false, follow: false },
};

export default async function AdminLoginPage() {
  const session = await getOptionalAdminSession();
  if (session) {
    redirect('/admin');
  }

  return (
    <main className="admin-root">
      <AdminLoginForm />
    </main>
  );
}

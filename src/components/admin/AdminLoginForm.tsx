'use client';

import { useState, type FormEvent } from 'react';
import { useRouter } from 'next/navigation';
import { LockKey } from '@phosphor-icons/react';

export function AdminLoginForm() {
  const router = useRouter();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setLoading(true);
    setError(null);

    try {
      const res = await fetch('/api/admin/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, password }),
      });
      const json = (await res.json()) as { error?: string };
      if (!res.ok) {
        setError(json.error || 'Authentication failed.');
        setLoading(false);
        return;
      }
      router.replace('/admin');
      router.refresh();
    } catch {
      setError('Network error while signing in.');
      setLoading(false);
    }
  };

  return (
    <div className="admin-login-wrap">
      <form className="admin-login-card" onSubmit={handleSubmit}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
          <span className="admin-kpi-icon">
            <LockKey size={18} weight="duotone" />
          </span>
          <div>
            <p className="admin-eyebrow">THE ASTHETICS · OPERATIONS</p>
            <h1 className="admin-title" style={{ fontSize: '24px' }}>
              Hospitality Sign In
            </h1>
          </div>
        </div>

        <label className="admin-field" htmlFor="admin-email">
          Work email
          <input
            id="admin-email"
            className="admin-input"
            type="email"
            autoComplete="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            required
          />
        </label>

        <label className="admin-field" htmlFor="admin-password">
          Password
          <input
            id="admin-password"
            className="admin-input"
            type="password"
            autoComplete="current-password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            required
          />
        </label>

        {error && (
          <div className="admin-alert-error" role="alert">
            {error}
          </div>
        )}

        <button className="admin-btn" type="submit" disabled={loading}>
          {loading ? 'Signing in…' : 'Sign In'}
        </button>

        <p style={{ margin: 0, fontSize: '12px', color: '#5B655F' }}>
          Authorized restaurant staff and administrators only. All sessions are audited.
        </p>
      </form>
    </div>
  );
}

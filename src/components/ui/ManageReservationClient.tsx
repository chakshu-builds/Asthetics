'use client';

import { useState } from 'react';
import Link from 'next/link';
import { ArrowLeft, CheckCircle, WarningCircle } from '@phosphor-icons/react';

export function ManageReservationClient({
  bookingReference,
  manageToken,
  initialStatus,
}: {
  bookingReference: string;
  manageToken: string;
  initialStatus: string;
}) {
  const [status, setStatus] = useState(initialStatus);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleCancel = async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch('/api/reservations/manage/cancel', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ bookingReference, manageToken }),
      });
      const json = (await res.json()) as { data?: { status: string }; error?: string };
      if (!res.ok || !json.data) {
        setError(json.error || 'Unable to cancel reservation.');
        setLoading(false);
        return;
      }
      setStatus(json.data.status);
    } catch {
      setError('Network error while cancelling reservation.');
    } finally {
      setLoading(false);
    }
  };

  const isCancelledOrClosed =
    status === 'CANCELLED' || status === 'COMPLETED' || status === 'NO_SHOW';

  return (
    <div style={{ display: 'grid', gap: '16px' }}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
        <span style={{ fontSize: '12px', color: '#839187', letterSpacing: '0.08em', textTransform: 'uppercase' }}>
          Reservation status
        </span>
        <span
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: '6px',
            padding: '4px 12px',
            borderRadius: '999px',
            fontSize: '11.5px',
            fontWeight: 600,
            letterSpacing: '0.06em',
            background: isCancelledOrClosed
              ? 'rgba(182, 130, 120, 0.18)'
              : 'rgba(36, 59, 48, 0.65)',
            border: isCancelledOrClosed
              ? '1px solid rgba(182, 130, 120, 0.45)'
              : '1px solid rgba(184, 166, 138, 0.45)',
            color: isCancelledOrClosed ? '#eed4ce' : '#F2EFE7',
          }}
        >
          {isCancelledOrClosed ? (
            <WarningCircle size={13} weight="fill" />
          ) : (
            <CheckCircle size={13} weight="fill" />
          )}
          {status}
        </span>
      </div>

      {error && (
        <p
          role="alert"
          style={{
            margin: 0,
            padding: '10px 14px',
            borderRadius: '10px',
            background: 'rgba(92, 54, 50, 0.28)',
            border: '1px solid rgba(182, 130, 120, 0.45)',
            fontSize: '12.5px',
            color: '#eed4ce',
          }}
        >
          {error}
        </p>
      )}

      {!isCancelledOrClosed ? (
        <button
          type="button"
          onClick={() => void handleCancel()}
          disabled={loading}
          style={{
            padding: '12px 20px',
            borderRadius: '999px',
            border: '1px solid rgba(182, 130, 120, 0.55)',
            background: 'rgba(92, 54, 50, 0.42)',
            color: '#F2EFE7',
            fontSize: '13px',
            fontWeight: 500,
            cursor: loading ? 'not-allowed' : 'pointer',
          }}
        >
          {loading ? 'Cancelling…' : 'Confirm Reservation Cancellation'}
        </button>
      ) : (
        <p style={{ margin: 0, fontSize: '12.5px', color: '#839187', lineHeight: 1.5 }}>
          This reservation is {status.toLowerCase()} and no longer holds a table.
        </p>
      )}

      <Link
        href="/"
        style={{
          display: 'inline-flex',
          alignItems: 'center',
          gap: '8px',
          fontSize: '13px',
          color: '#B8A68A',
          textDecoration: 'none',
          justifySelf: 'start',
        }}
      >
        <ArrowLeft size={14} />
        <span>Return to THE ASTHETICS</span>
      </Link>
    </div>
  );
}

'use client';

import { useCallback, useEffect, useState } from 'react';
import { ArrowsClockwise, Plus, Prohibit, CheckCircle } from '@phosphor-icons/react';
import { fromZUpTuple } from '@/lib/navigation';
import type { AdminRole } from '@prisma/client';

export interface AdminTableNode {
  id: number;
  displayNumber: string;
  zone: string;
  zoneName: string;
  capacity: number;
  isActive: boolean;
  status: 'available' | 'reserved' | 'blocked' | 'inactive';
  blockingRule: { dayOfWeek: number; notes: string | null } | null;
  allRules: Array<{ id: number; dayOfWeek: number; isBlocked: boolean; notes: string | null }>;
  lookAt: [number, number, number];
  activeReservation: {
    id: string;
    bookingReference: string;
    status: string;
    source: string;
    guests: number;
    time: string;
    customerName: string;
    customerPhone: string | null;
  } | null;
}

function toSvgCoords(x: number, z: number): [number, number] {
  return [160 + x * 10.1, 30 + (z + 23) * 10.2];
}

function rectProps(x: number, z: number, w: number, h: number) {
  const [sx, sy] = toSvgCoords(x, z);
  return { x: sx, y: sy, width: w * 10.1, height: h * 10.2, rx: 4 };
}

export function AdminFloorPlanTab({
  date,
  time,
  onDateChange,
  onTimeChange,
  userRole,
  onOpenManualBooking,
}: {
  date: string;
  time: string;
  onDateChange: (d: string) => void;
  onTimeChange: (t: string) => void;
  userRole: AdminRole;
  onOpenManualBooking: (tableId: number) => void;
}) {
  const [tables, setTables] = useState<AdminTableNode[]>([]);
  const [dayOfWeek, setDayOfWeek] = useState<number>(2);
  const [restaurantOpen, setRestaurantOpen] = useState(true);
  const [reason, setReason] = useState<string | null>(null);
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [loading, setLoading] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'error'; msg: string } | null>(null);
  const [blockNote, setBlockNote] = useState('');

  const loadTables = useCallback(async () => {
    setLoading(true);
    try {
      const qs = new URLSearchParams({ date, time });
      const res = await fetch(`/api/admin/tables?${qs.toString()}`, { cache: 'no-store' });
      const json = (await res.json()) as {
        data?: {
          dayOfWeek: number;
          restaurantOpen: boolean;
          reason: string | null;
          tables: AdminTableNode[];
        };
        error?: string;
      };
      if (res.ok && json.data) {
        setTables(json.data.tables);
        setDayOfWeek(json.data.dayOfWeek);
        setRestaurantOpen(json.data.restaurantOpen);
        setReason(json.data.reason);
      } else {
        setFeedback({ type: 'error', msg: json.error || 'Failed to load floor plan.' });
      }
    } catch {
      setFeedback({ type: 'error', msg: 'Network error loading floor plan.' });
    } finally {
      setLoading(false);
    }
  }, [date, time]);

  useEffect(() => {
    let active = true;
    const qs = new URLSearchParams({ date, time });
    fetch(`/api/admin/tables?${qs.toString()}`, { cache: 'no-store' })
      .then((res) => res.json().then((json) => ({ ok: res.ok, json })))
      .then(({ ok, json }) => {
        if (!active) return;
        const payload = json as {
          data?: {
            dayOfWeek: number;
            restaurantOpen: boolean;
            reason: string | null;
            tables: AdminTableNode[];
          };
          error?: string;
        };
        if (ok && payload.data) {
          setTables(payload.data.tables);
          setDayOfWeek(payload.data.dayOfWeek);
          setRestaurantOpen(payload.data.restaurantOpen);
          setReason(payload.data.reason);
        } else {
          setFeedback({ type: 'error', msg: payload.error || 'Failed to load floor plan.' });
        }
      })
      .catch(() => {
        if (active) setFeedback({ type: 'error', msg: 'Network error loading floor plan.' });
      });
    return () => {
      active = false;
    };
  }, [date, time]);

  const selectedTable = tables.find((t) => t.id === selectedId) ?? null;

  const mutateTable = async (tableId: number, payload: Record<string, unknown>) => {
    setFeedback(null);
    const res = await fetch(`/api/admin/tables/${tableId}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    const json = (await res.json()) as { error?: string };
    if (!res.ok) {
      setFeedback({ type: 'error', msg: json.error || 'Table update failed.' });
      return;
    }
    setFeedback({ type: 'ok', msg: `Table ${String(tableId).padStart(2, '0')} updated.` });
    await loadTables();
  };

  return (
    <div style={{ display: 'grid', gap: '16px' }}>
      <div className="admin-toolbar">
        <input
          className="admin-input"
          type="date"
          aria-label="Floor plan date"
          value={date}
          onChange={(e) => onDateChange(e.target.value)}
        />
        <input
          className="admin-input"
          type="time"
          aria-label="Floor plan time"
          value={time}
          onChange={(e) => onTimeChange(e.target.value)}
        />
        <button className="admin-btn-ghost" type="button" onClick={() => void loadTables()}>
          <ArrowsClockwise size={14} />
          <span>{loading ? 'Refreshing…' : 'Refresh'}</span>
        </button>
        {!restaurantOpen && reason && (
          <span style={{ color: '#9F3A32', fontSize: '12.5px', fontWeight: 500 }}>{reason}</span>
        )}
      </div>

      {feedback && (
        <div className={feedback.type === 'error' ? 'admin-alert-error' : 'admin-alert-ok'}>
          {feedback.msg}
        </div>
      )}

      <div className="admin-grid-2">
        <div className="admin-card">
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <span className="admin-eyebrow">ARCHITECTURAL PLAN · 36 TABLES</span>
            <div style={{ display: 'flex', gap: '12px', fontSize: '11.5px', color: '#4A534D' }}>
              <span>● Available</span>
              <span style={{ color: '#9F3A32' }}>● Reserved</span>
              <span style={{ color: '#59544B' }}>● Blocked</span>
            </div>
          </div>

          <svg
            viewBox="0 0 320 370"
            style={{
              width: '100%',
              maxWidth: '460px',
              margin: '0 auto',
              display: 'block',
              background: '#FAF8F3',
              borderRadius: '10px',
              border: '1px solid #E4DFD3',
            }}
            aria-label="Administrator 36-table floor plan"
          >
            <rect {...rectProps(-14, -22.7, 28, 9)} fill="#EFECE4" stroke="#D2CBBD" strokeWidth={0.75} />
            <rect {...rectProps(-13, -13.5, 12, 2)} fill="#E2ECE8" stroke="#BDD0C8" strokeWidth={0.75} />
            <rect {...rectProps(1, -13.5, 12, 2)} fill="#E2ECE8" stroke="#BDD0C8" strokeWidth={0.75} />
            <rect {...rectProps(-13, -11.5, 26, 4.5)} fill="#F4F1EA" stroke="#D2CBBD" strokeWidth={0.75} />
            <rect {...rectProps(-13, -7, 26, 14)} fill="#F7F5EF" stroke="#D2CBBD" strokeWidth={0.75} />
            <rect {...rectProps(-12.3, 4.7, 9.6, 1.3)} fill="#EAE3D5" stroke="#B8A68A" strokeWidth={0.75} />

            {tables.map((t) => {
              const [wx, , wz] = fromZUpTuple(t.lookAt);
              const [sx, sy] = toSvgCoords(wx, wz);
              const isSel = selectedId === t.id;
              let fill = '#243B30';
              let stroke = '#1B2D24';
              let text = '#F2EFE7';
              if (t.status === 'reserved') {
                fill = '#F9E6E3';
                stroke = '#C86D63';
                text = '#8A2B22';
              } else if (t.status === 'blocked' || t.status === 'inactive') {
                fill = '#E6E2D8';
                stroke = '#BDB7AA';
                text = '#6B726D';
              }
              if (isSel) {
                fill = '#B8A68A';
                stroke = '#101512';
                text = '#101512';
              }

              return (
                <g
                  key={t.id}
                  style={{ cursor: 'pointer' }}
                  onClick={() => setSelectedId(t.id)}
                  role="button"
                  tabIndex={0}
                  aria-label={`${t.displayNumber} ${t.zoneName} ${t.status}`}
                >
                  <rect
                    x={sx - 8.5}
                    y={sy - 7.5}
                    width={17}
                    height={15}
                    rx={5}
                    fill={fill}
                    stroke={stroke}
                    strokeWidth={isSel ? 1.5 : 0.9}
                  />
                  <text
                    x={sx}
                    y={sy + 2.8}
                    textAnchor="middle"
                    fill={text}
                    fontSize={7.8}
                    fontWeight={600}
                  >
                    {String(t.id).padStart(2, '0')}
                  </text>
                </g>
              );
            })}
          </svg>
        </div>

        <div className="admin-card" style={{ alignContent: 'start', gap: '14px' }}>
          {selectedTable ? (
            <>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <div>
                  <p className="admin-eyebrow">{selectedTable.zoneName}</p>
                  <h3 style={{ margin: '3px 0 0', fontSize: '20px', fontWeight: 600 }}>
                    {selectedTable.displayNumber} · {selectedTable.capacity} seats
                  </h3>
                </div>
                <span
                  className={`admin-badge ${
                    selectedTable.status === 'reserved'
                      ? 'CANCELLED'
                      : selectedTable.status === 'inactive' || selectedTable.status === 'blocked'
                        ? 'COMPLETED'
                        : 'CONFIRMED'
                  }`}
                >
                  {selectedTable.status}
                </span>
              </div>

              {selectedTable.activeReservation ? (
                <div
                  style={{
                    padding: '14px',
                    borderRadius: '10px',
                    background: '#FAF8F3',
                    border: '1px solid #E4DFD3',
                    display: 'grid',
                    gap: '4px',
                  }}
                >
                  <p className="admin-eyebrow">ACTIVE BOOKING</p>
                  <div style={{ fontSize: '14px', fontWeight: 600 }}>
                    <span className="admin-mono">{selectedTable.activeReservation.bookingReference}</span> ·{' '}
                    {selectedTable.activeReservation.customerName}
                  </div>
                  <div style={{ fontSize: '12.5px', color: '#4A534D' }}>
                    {selectedTable.activeReservation.guests} guests ·{' '}
                    {selectedTable.activeReservation.time} ·{' '}
                    {selectedTable.activeReservation.source} ({selectedTable.activeReservation.status})
                  </div>
                </div>
              ) : (
                <p style={{ margin: 0, fontSize: '13px', color: '#4A534D' }}>
                  No active reservation at {time} on {date}.
                </p>
              )}

              <div className="admin-toolbar">
                {selectedTable.status === 'available' && (
                  <button
                    className="admin-btn"
                    type="button"
                    onClick={() => onOpenManualBooking(selectedTable.id)}
                  >
                    <Plus size={14} />
                    <span>Create Manual Booking</span>
                  </button>
                )}

                {selectedTable.blockingRule ? (
                  <button
                    className="admin-btn-ghost"
                    type="button"
                    onClick={() =>
                      void mutateTable(selectedTable.id, {
                        action: 'unblockDay',
                        dayOfWeek: selectedTable.blockingRule!.dayOfWeek,
                      })
                    }
                  >
                    <CheckCircle size={14} />
                    <span>Unblock Table</span>
                  </button>
                ) : (
                  <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', width: '100%' }}>
                    <input
                      className="admin-input"
                      style={{ flex: 1 }}
                      placeholder="Block reason (optional)"
                      value={blockNote}
                      onChange={(e) => setBlockNote(e.target.value)}
                    />
                    <button
                      className="admin-btn-ghost"
                      type="button"
                      onClick={() =>
                        void mutateTable(selectedTable.id, {
                          action: 'blockDay',
                          dayOfWeek,
                          notes: blockNote || 'Temporarily blocked by staff',
                        })
                      }
                    >
                      <Prohibit size={14} />
                      <span>Block for Day</span>
                    </button>
                  </div>
                )}

                {userRole === 'ADMIN' && (
                  <button
                    className={selectedTable.isActive ? 'admin-btn-danger' : 'admin-btn'}
                    type="button"
                    onClick={() =>
                      void mutateTable(selectedTable.id, {
                        action: 'setActive',
                        isActive: !selectedTable.isActive,
                      })
                    }
                  >
                    {selectedTable.isActive ? 'Deactivate Table' : 'Activate Table'}
                  </button>
                )}
              </div>
            </>
          ) : (
            <div style={{ padding: '24px 0', textAlign: 'center', color: '#4A534D', fontSize: '13.5px' }}>
              Select any table on the architectural floor plan to inspect its live status, view
              bookings, create a manual reservation, or manage day-level restrictions.
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

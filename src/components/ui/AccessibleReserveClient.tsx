'use client';

import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import Link from 'next/link';
import {
  ArrowLeft,
  CalendarCheck,
  CheckCircle,
  Clock,
  Users,
  WarningCircle,
} from '@phosphor-icons/react';
import type { ActiveBookingConfirmation, LiveTableAvailability } from '@/types/asthetics';

function getDefaultDate(): string {
  const d = new Date();
  if (d.getHours() >= 20 || d.getDay() === 1) d.setDate(d.getDate() + 1);
  if (d.getDay() === 1) d.setDate(d.getDate() + 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(
    d.getDate(),
  ).padStart(2, '0')}`;
}

export function AccessibleReserveClient() {
  const [date, setDate] = useState(getDefaultDate);
  const [time, setTime] = useState('19:00');
  const [guests, setGuests] = useState(2);
  const [zoneFilter, setZoneFilter] = useState('ALL');

  const [tables, setTables] = useState<LiveTableAvailability[]>([]);
  const [restaurantOpen, setRestaurantOpen] = useState(true);
  const [closedReason, setClosedReason] = useState<string | null>(null);
  const [loadingAvail, setLoadingAvail] = useState(true);
  const [refreshTick, setRefreshTick] = useState(0);

  const [selectedTableId, setSelectedTableId] = useState<number | null>(null);
  const [seatPref, setSeatPref] = useState<number>(1);
  const [firstName, setFirstName] = useState('');
  const [lastName, setLastName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [specialRequests, setSpecialRequests] = useState('');

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [confirmation, setConfirmation] = useState<ActiveBookingConfirmation | null>(null);

  const loadAvailability = useCallback(() => {
    setLoadingAvail(true);
    setError(null);
    setRefreshTick((t) => t + 1);
  }, []);

  useEffect(() => {
    let active = true;
    const qs = new URLSearchParams({
      date,
      time,
      guests: String(guests),
    });
    fetch(`/api/availability?${qs.toString()}`, { cache: 'no-store' })
      .then((res) => res.json().then((json) => ({ ok: res.ok, json })))
      .then(({ ok, json }) => {
        if (!active) return;
        const payload = json as {
          data?: {
            restaurantOpen: boolean;
            reason: string | null;
            tables: LiveTableAvailability[];
          };
          error?: string;
        };
        if (ok && payload.data) {
          setTables(payload.data.tables);
          setRestaurantOpen(payload.data.restaurantOpen);
          setClosedReason(payload.data.reason);
          setSelectedTableId((prev) => {
            const stillValid = payload.data!.tables.find(
              (t) => t.tableId === prev && t.status === 'available',
            );
            if (stillValid) return prev;
            return payload.data!.tables.find((t) => t.status === 'available')?.tableId ?? null;
          });
        } else {
          setError(payload.error || 'Unable to load table availability.');
        }
      })
      .catch(() => {
        if (active) setError('Network error while checking availability.');
      })
      .finally(() => {
        if (active) setLoadingAvail(false);
      });
    return () => {
      active = false;
    };
  }, [date, time, guests, refreshTick]);

  const filteredTables = useMemo(() => {
    if (zoneFilter === 'ALL') return tables;
    return tables.filter((t) => t.zone === zoneFilter);
  }, [tables, zoneFilter]);

  const selectedTable = useMemo(
    () => tables.find((t) => t.tableId === selectedTableId) ?? null,
    [tables, selectedTableId],
  );

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!selectedTable || selectedTable.status !== 'available') {
      setError('Please select an available table.');
      return;
    }
    setSubmitting(true);
    setError(null);
    try {
      const seatCode = `${selectedTable.displayNumber}-S0${seatPref}`;
      const res = await fetch('/api/reservations', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Idempotency-Key':
            typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
              ? crypto.randomUUID()
              : `a11y-${Date.now()}`,
        },
        body: JSON.stringify({
          tableId: selectedTable.tableId,
          seatCodePreference: seatCode,
          date,
          time,
          guests,
          firstName: firstName.trim(),
          lastName: lastName.trim(),
          email: email.trim(),
          phone: phone.trim() || undefined,
          specialRequests: specialRequests.trim() || undefined,
        }),
      });
      const json = (await res.json()) as {
        data?: ActiveBookingConfirmation;
        error?: string;
      };
      if (!res.ok || !json.data) {
        setError(json.error || 'Unable to complete reservation.');
        return;
      }
      setConfirmation(json.data);
      void loadAvailability();
    } catch {
      setError('Network error while submitting reservation.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleCancel = async () => {
    if (!confirmation?.cancellationToken) return;
    setSubmitting(true);
    setError(null);
    try {
      const res = await fetch('/api/reservations/cancel', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          bookingReference: confirmation.bookingReference,
          cancellationToken: confirmation.cancellationToken,
        }),
      });
      const json = (await res.json()) as {
        data?: { alreadyCancelled: boolean; reservation: ActiveBookingConfirmation };
        error?: string;
      };
      if (!res.ok || !json.data) {
        setError(json.error || 'Unable to cancel reservation.');
        return;
      }
      setConfirmation(json.data.reservation);
      void loadAvailability();
    } catch {
      setError('Network error while cancelling reservation.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <main className="reserve-page">
      <div className="reserve-shell">
        <header className="reserve-header">
          <div>
            <p className="reserve-eyebrow">THE ASTHETICS · ACCESSIBLE RESERVATIONS</p>
            <h1>Reserve your table.</h1>
            <p className="reserve-subtitle">
              Full keyboard &amp; screen-reader booking across all 36 tables without requiring 3D WebGL.
            </p>
            <p className="portfolio-demo-note" role="note">
              Portfolio demonstration: reservations are simulated in a demo database and do not book a real restaurant.
            </p>
          </div>
          <Link href="/" className="reserve-back-pill">
            <ArrowLeft size={15} />
            <span>Interactive 3D View</span>
          </Link>
        </header>

        <section className="reserve-controls" aria-label="Availability filters">
          <label htmlFor="a11y-date">
            <span>
              <CalendarCheck size={14} aria-hidden="true" /> Date
            </span>
            <input
              id="a11y-date"
              type="date"
              min={getDefaultDate()}
              value={date}
              onChange={(e) => setDate(e.target.value)}
            />
          </label>
          <label htmlFor="a11y-time">
            <span>
              <Clock size={14} aria-hidden="true" /> Time
            </span>
            <input
              id="a11y-time"
              type="time"
              value={time}
              onChange={(e) => setTime(e.target.value)}
            />
          </label>
          <label htmlFor="a11y-guests">
            <span>
              <Users size={14} aria-hidden="true" /> Party size
            </span>
            <select
              id="a11y-guests"
              value={guests}
              onChange={(e) => setGuests(Number(e.target.value))}
            >
              <option value={1}>1 guest</option>
              <option value={2}>2 guests</option>
              <option value={3}>3 guests</option>
              <option value={4}>4 guests</option>
            </select>
          </label>
          <label htmlFor="a11y-zone">
            <span>Dining zone</span>
            <select
              id="a11y-zone"
              value={zoneFilter}
              onChange={(e) => setZoneFilter(e.target.value)}
            >
              <option value="ALL">All 4 zones</option>
              <option value="Window">Window Seating</option>
              <option value="Dining">Main Dining Hall</option>
              <option value="Terrace">Ocean Terrace</option>
              <option value="Sunset">Sunset Deck</option>
            </select>
          </label>
        </section>

        {!restaurantOpen && closedReason && (
          <div role="status" className="reserve-alert">
            <WarningCircle size={16} aria-hidden="true" />
            <span>{closedReason}</span>
          </div>
        )}

        <div className="reserve-grid">
          <section className="reserve-card" aria-labelledby="tables-heading">
            <div className="reserve-card-head">
              <h2 id="tables-heading">1. Choose a table</h2>
              <span className="reserve-count" role="status">
                {loadingAvail
                  ? 'Checking availability…'
                  : `${filteredTables.filter((t) => t.status === 'available').length} available`}
              </span>
            </div>

            <div className="reserve-table-grid" role="radiogroup" aria-label="Available tables">
              {filteredTables.map((t) => {
                const isSelected = selectedTableId === t.tableId;
                const isAvail = t.status === 'available';
                return (
                  <button
                    key={t.tableId}
                    type="button"
                    role="radio"
                    aria-checked={isSelected}
                    disabled={!isAvail}
                    onClick={() => setSelectedTableId(t.tableId)}
                    className={`reserve-table-btn is-${t.status}${isSelected ? ' is-selected' : ''}`}
                  >
                    <strong>{t.displayNumber}</strong>
                    <span>{t.zoneName}</span>
                    <small>{t.status.toUpperCase()}</small>
                  </button>
                );
              })}
            </div>
          </section>

          <section className="reserve-card" aria-labelledby="booking-heading">
            <h2 id="booking-heading">2. Guest details</h2>

            {confirmation ? (
              <div className="reserve-confirm" role="status">
                <div className="reserve-confirm-head">
                  <CheckCircle size={20} weight="fill" aria-hidden="true" />
                  <div>
                    <p className="reserve-eyebrow">
                      {confirmation.status === 'CANCELLED'
                        ? 'RESERVATION CANCELLED'
                        : 'RESERVATION CONFIRMED'}
                    </p>
                    <strong>{confirmation.bookingReference}</strong>
                  </div>
                </div>
                <p>
                  {confirmation.tableNumber} ({confirmation.zoneName}) · {confirmation.guests}{' '}
                  {confirmation.guests === 1 ? 'guest' : 'guests'} · {confirmation.date} at{' '}
                  {confirmation.time} ({confirmation.durationMinutes} min)
                </p>
                {confirmation.cancellationToken && confirmation.status !== 'CANCELLED' && (
                  <div className="reserve-token">
                    <span>Cancellation token:</span>
                    <code>{confirmation.cancellationToken}</code>
                  </div>
                )}
                <div className="reserve-actions">
                  {confirmation.status !== 'CANCELLED' && confirmation.cancellationToken && (
                    <button
                      type="button"
                      className="reserve-btn-secondary"
                      disabled={submitting}
                      onClick={() => void handleCancel()}
                    >
                      {submitting ? 'Cancelling…' : 'Cancel reservation'}
                    </button>
                  )}
                  <button
                    type="button"
                    className="reserve-btn-secondary"
                    onClick={() => setConfirmation(null)}
                  >
                    Book another table
                  </button>
                </div>
              </div>
            ) : (
              <form className="reserve-form" onSubmit={handleSubmit}>
                <p className="reserve-selected-summary" role="status">
                  {selectedTable
                    ? `Selected: ${selectedTable.displayNumber} (${selectedTable.zoneName}, ${selectedTable.capacity} seats)`
                    : 'No available table selected.'}
                </p>

                <label htmlFor="a11y-seat">
                  Preferred viewpoint (optional)
                  <select
                    id="a11y-seat"
                    value={seatPref}
                    onChange={(e) => setSeatPref(Number(e.target.value))}
                  >
                    <option value={1}>Seat 01</option>
                    <option value={2}>Seat 02</option>
                    <option value={3}>Seat 03</option>
                    <option value={4}>Seat 04</option>
                  </select>
                </label>

                <div className="reserve-two-col">
                  <label htmlFor="a11y-first">
                    First name
                    <input
                      id="a11y-first"
                      type="text"
                      required
                      value={firstName}
                      onChange={(e) => setFirstName(e.target.value)}
                    />
                  </label>
                  <label htmlFor="a11y-last">
                    Last name
                    <input
                      id="a11y-last"
                      type="text"
                      required
                      value={lastName}
                      onChange={(e) => setLastName(e.target.value)}
                    />
                  </label>
                </div>

                <label htmlFor="a11y-email">
                  Email address
                  <input
                    id="a11y-email"
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                  />
                </label>

                <label htmlFor="a11y-phone">
                  Phone (optional)
                  <input
                    id="a11y-phone"
                    type="tel"
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                  />
                </label>

                <label htmlFor="a11y-notes">
                  Special requests (optional)
                  <input
                    id="a11y-notes"
                    type="text"
                    value={specialRequests}
                    onChange={(e) => setSpecialRequests(e.target.value)}
                  />
                </label>

                {error && (
                  <p role="alert" className="reserve-alert">
                    <WarningCircle size={15} aria-hidden="true" />
                    <span>{error}</span>
                  </p>
                )}

                <button
                  type="submit"
                  className="reserve-btn-primary"
                  disabled={submitting || !selectedTable || selectedTable.status !== 'available'}
                >
                  {submitting
                    ? 'Confirming…'
                    : selectedTable
                      ? `Reserve ${selectedTable.displayNumber}`
                      : 'Select an available table'}
                </button>
              </form>
            )}
          </section>
        </div>
      </div>
    </main>
  );
}

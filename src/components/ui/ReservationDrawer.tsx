'use client';

import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import gsap from 'gsap';
import { SEAT_ZONE_LABELS } from '@/lib/navigation';
import { useFocusTrap } from '@/lib/useFocusTrap';
import { useExperienceStore } from '@/store/useExperienceStore';
import { ArrowIcon, CloseIcon, CompassIcon, UsersIcon } from './Icons';
import { BrandMark } from './BrandMark';
import { SeatSelector } from './SeatSelector';

export function ReservationDrawer() {
  const seated = useExperienceStore((s) => s.seated);
  const mapOpen = useExperienceStore((s) => s.mapOpen);
  const selectedSeat = useExperienceStore((s) => s.selectedSeat);
  const tables = useExperienceStore((s) => s.tables);
  const reservation = useExperienceStore((s) => s.reservation);
  const availability = useExperienceStore((s) => s.availability);
  const bookingLoading = useExperienceStore((s) => s.bookingLoading);
  const bookingError = useExperienceStore((s) => s.bookingError);
  const activeBooking = useExperienceStore((s) => s.activeBooking);
  const updateReservation = useExperienceStore((s) => s.updateReservation);
  const submitReservation = useExperienceStore((s) => s.submitReservation);
  const lookupReservation = useExperienceStore((s) => s.lookupReservation);
  const cancelReservation = useExperienceStore((s) => s.cancelReservation);
  const clearBookingState = useExperienceStore((s) => s.clearBookingState);
  const controller = useExperienceStore((s) => s.controller);

  const [firstName, setFirstName] = useState('');
  const [lastName, setLastName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [specialRequests, setSpecialRequests] = useState('');

  const [manageMode, setManageMode] = useState(false);
  const [detailsOpen, setDetailsOpen] = useState(false);
  const [lookupRef, setLookupRef] = useState('');
  const [lookupToken, setLookupToken] = useState('');

  const drawerRef = useRef<HTMLElement | null>(null);
  useFocusTrap(seated && !mapOpen, drawerRef, () => void controller?.standUp());

  const minDate = useMemo(() => {
    const today = new Date();
    const y = today.getFullYear();
    const m = String(today.getMonth() + 1).padStart(2, '0');
    const d = String(today.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
  }, []);

  useEffect(() => {
    if (!seated || !drawerRef.current) return;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;

    const ctx = gsap.context(() => {
      gsap.fromTo(
        drawerRef.current,
        { opacity: 0.9, y: 12 },
        { opacity: 1, y: 0, duration: 0.22, ease: 'expo.out', clearProps: 'transform,opacity' },
      );
    }, drawerRef);

    return () => ctx.revert();
  }, [seated, selectedSeat?.tableId]);

  if (!seated || !selectedSeat || mapOpen) {
    return null;
  }

  const tableSeats = tables.get(selectedSeat.tableId) ?? [selectedSeat];
  const liveTable = availability.tablesById[selectedSeat.tableId];
  const isAvailable = liveTable?.status === 'available';
  const statusLabel =
    availability.status === 'loading'
      ? 'Checking…'
      : liveTable?.status === 'available'
        ? 'Available'
        : liveTable?.status === 'reserved'
          ? 'Reserved'
          : 'Unavailable';

  const handleSubmit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    void submitReservation({
      firstName,
      lastName,
      email,
      phone,
      specialRequests,
    });
  };

  const handleLookup = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    void lookupReservation(lookupRef, lookupToken);
  };

  return (
    <section
      id="panel"
      ref={drawerRef}
      className="drawer drawer-right"
      role="region"
      aria-label="Seat and table reservation"
    >
      <div className="section-head">
        <div>
          <p className="eyebrow" id="zone">
            {SEAT_ZONE_LABELS[selectedSeat.zone]}
          </p>
          <h2 id="table">Table {String(selectedSeat.tableId).padStart(2, '0')}</h2>
        </div>
        <button
          id="stand"
          type="button"
          className="icon-button"
          aria-label="Stand up and return to exploration"
          onClick={() => void controller?.standUp()}
        >
          <CloseIcon />
        </button>
      </div>

      <div className="table-meta-line">
        <span>
          <UsersIcon /> 4 seats
        </span>
        <span className="meta-dot" aria-hidden="true">
          ·
        </span>
        <span>
          <CompassIcon /> {selectedSeat.seatId}
        </span>
        <span
          className={`status-pill is-${liveTable?.status ?? 'available'}`}
          aria-live="polite"
        >
          {statusLabel}
        </span>
      </div>

      <SeatSelector
        seats={tableSeats}
        activeSeatId={selectedSeat.seatId}
        onSelectSeat={(seat) => void controller?.chooseSeat(seat)}
      />

      <p className="portfolio-demo-note" role="note">
        Portfolio demonstration: bookings are simulated in a demo database and do not reserve a real restaurant.
      </p>

      {activeBooking ? (
        <div id="result" className="booking-card confirmation-editorial" role="status">
          <div className="confirmation-brand-head">
            <BrandMark variant="lockup" />
            <span className={`status-pill is-${activeBooking.status === 'CANCELLED' ? 'reserved' : 'available'}`}>
              {activeBooking.status === 'CANCELLED' ? 'Cancelled' : 'Confirmed'}
            </span>
          </div>

          <div className="confirmation-ref-row">
            <span className="eyebrow">RESERVATION REFERENCE</span>
            <strong className="confirmation-ref-code">{activeBooking.bookingReference}</strong>
          </div>

          <dl className="confirmation-grid">
            {firstName && lastName && (
              <div>
                <dt>Guest</dt>
                <dd>{firstName} {lastName}</dd>
              </div>
            )}
            <div>
              <dt>Table &amp; Zone</dt>
              <dd>{activeBooking.tableNumber} · {activeBooking.zoneName}</dd>
            </div>
            <div>
              <dt>Date</dt>
              <dd>{activeBooking.date}</dd>
            </div>
            <div>
              <dt>Time</dt>
              <dd>{activeBooking.time} ({activeBooking.durationMinutes} min)</dd>
            </div>
            <div>
              <dt>Party</dt>
              <dd>{activeBooking.guests} {activeBooking.guests === 1 ? 'guest' : 'guests'}</dd>
            </div>
            {activeBooking.seatCodePreference && (
              <div>
                <dt>Viewpoint</dt>
                <dd>{activeBooking.seatCodePreference}</dd>
              </div>
            )}
          </dl>

          {activeBooking.cancellationToken && activeBooking.status !== 'CANCELLED' && (
            <div className="token-box">
              <span className="fineprint">Manage / cancellation token:</span>
              <code>{activeBooking.cancellationToken}</code>
            </div>
          )}

          <div className="booking-actions">
            {activeBooking.status !== 'CANCELLED' && activeBooking.cancellationToken && (
              <button
                type="button"
                className="arch-secondary"
                disabled={bookingLoading}
                onClick={() =>
                  void cancelReservation(
                    activeBooking.bookingReference,
                    activeBooking.cancellationToken!
                  )
                }
              >
                {bookingLoading ? 'Cancelling…' : 'Cancel reservation'}
              </button>
            )}
            <button
              type="button"
              className="arch-secondary"
              onClick={() => {
                clearBookingState();
                setManageMode(false);
                setDetailsOpen(false);
              }}
            >
              Book another
            </button>
          </div>
        </div>
      ) : manageMode ? (
        <form id="manage-booking" onSubmit={handleLookup}>
          <div className="field-heading">
            <span>MANAGE RESERVATION</span>
            <button
              type="button"
              className="text-link"
              onClick={() => {
                setManageMode(false);
                clearBookingState();
              }}
            >
              Back to booking
            </button>
          </div>
          <label htmlFor="lookup-ref">
            Booking reference
            <input
              id="lookup-ref"
              type="text"
              placeholder="AST-XXXXXX"
              value={lookupRef}
              onChange={(e) => setLookupRef(e.target.value.toUpperCase())}
              required
            />
          </label>
          <label htmlFor="lookup-token">
            Cancellation token
            <input
              id="lookup-token"
              type="password"
              placeholder="Paste your cancellation token"
              value={lookupToken}
              onChange={(e) => setLookupToken(e.target.value)}
              required
            />
          </label>
          {bookingError && (
            <p role="alert" className="fineprint error-box">
              {bookingError}
            </p>
          )}
          <button
            className="arch-primary full-width"
            type="submit"
            disabled={bookingLoading}
          >
            <span>{bookingLoading ? 'Looking up…' : 'Find reservation'}</span>
            <ArrowIcon />
          </button>
        </form>
      ) : (
        <form id="book" onSubmit={handleSubmit}>
          <div className="field-heading">
            <span>02 · RESERVE TABLE</span>
            <button
              type="button"
              className="text-link"
              onClick={() => {
                setManageMode(true);
                clearBookingState();
              }}
            >
              Manage booking
            </button>
          </div>

          <div className="form-row">
            <label htmlFor="date">
              Date
              <input
                id="date"
                type="date"
                min={minDate}
                value={reservation.date}
                onChange={(e) =>
                  updateReservation({ date: e.target.value, submittedSummary: null })
                }
                required
              />
            </label>
            <label htmlFor="time">
              Time
              <input
                id="time"
                type="time"
                value={reservation.time}
                onChange={(e) =>
                  updateReservation({ time: e.target.value, submittedSummary: null })
                }
                required
              />
            </label>
          </div>

          <label htmlFor="guests">
            Party size
            <select
              id="guests"
              value={reservation.guests}
              onChange={(e) =>
                updateReservation({ guests: Number(e.target.value), submittedSummary: null })
              }
            >
              <option value={1}>1 guest</option>
              <option value={2}>2 guests</option>
              <option value={3}>3 guests</option>
              <option value={4}>4 guests</option>
            </select>
          </label>

          {liveTable && !isAvailable && (
            <p role="status" className="fineprint error-box">
              {liveTable.reason || 'This table is unavailable for the selected time.'}
            </p>
          )}

          {!detailsOpen ? (
            <button
              id="continue-details"
              className="arch-primary full-width"
              type="button"
              disabled={availability.status === 'ready' && !isAvailable}
              onClick={() => setDetailsOpen(true)}
            >
              <span>
                {isAvailable || availability.status !== 'ready'
                  ? `Reserve Table ${String(selectedSeat.tableId).padStart(2, '0')}`
                  : 'Table unavailable'}
              </span>
              <ArrowIcon />
            </button>
          ) : (
            <>
              <div className="form-row">
                <label htmlFor="firstName">
                  First name
                  <input
                    id="firstName"
                    type="text"
                    autoComplete="given-name"
                    value={firstName}
                    onChange={(e) => setFirstName(e.target.value)}
                    required
                  />
                </label>
                <label htmlFor="lastName">
                  Last name
                  <input
                    id="lastName"
                    type="text"
                    autoComplete="family-name"
                    value={lastName}
                    onChange={(e) => setLastName(e.target.value)}
                    required
                  />
                </label>
              </div>

              <div className="form-row">
                <label htmlFor="email">
                  Email
                  <input
                    id="email"
                    type="email"
                    autoComplete="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    required
                  />
                </label>
                <label htmlFor="phone">
                  Phone (optional)
                  <input
                    id="phone"
                    type="tel"
                    autoComplete="tel"
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                  />
                </label>
              </div>

              <label htmlFor="specialRequests">
                Notes (optional)
                <input
                  id="specialRequests"
                  type="text"
                  maxLength={400}
                  placeholder="Allergies or occasion"
                  value={specialRequests}
                  onChange={(e) => setSpecialRequests(e.target.value)}
                />
              </label>

              {bookingError && (
                <p role="alert" className="fineprint error-box">
                  {bookingError}
                </p>
              )}

              <button
                className="arch-primary full-width"
                type="submit"
                disabled={bookingLoading || (availability.status === 'ready' && !isAvailable)}
              >
                <span>
                  {bookingLoading
                    ? 'Confirming…'
                    : `Confirm Table ${String(selectedSeat.tableId).padStart(2, '0')}`}
                </span>
                <ArrowIcon />
              </button>
            </>
          )}

          <p className="fineprint demo-note">
            Seat {selectedSeat.seatId} is saved as your viewpoint preference; booking reserves the
            complete table for {availability.durationMinutes} minutes.
          </p>
        </form>
      )}
    </section>
  );
}

'use client';

import type { Seat } from '@/types/asthetics';

interface SeatSelectorProps {
  seats: Seat[];
  activeSeatId: string;
  onSelectSeat: (seat: Seat) => void;
}

export function SeatSelector({
  seats,
  activeSeatId,
  onSelectSeat,
}: SeatSelectorProps) {
  const activeIndex = Math.max(
    0,
    seats.findIndex((s) => s.seatId === activeSeatId),
  );

  return (
    <div className="seat-section">
      <div className="field-heading">
        <span>PERSPECTIVE</span>
        <span id="seatLabel" className="seat-active-badge">
          Seat {String(activeIndex + 1).padStart(2, '0')}
        </span>
      </div>
      <div id="seats" className="seats-segmented" role="group" aria-label="Preview a seat">
        {seats.map((seat, idx) => {
          const active = seat.seatId === activeSeatId;
          return (
            <button
              key={seat.seatId}
              type="button"
              className={active ? 'seat-seg active' : 'seat-seg'}
              aria-pressed={active}
              onClick={() => onSelectSeat(seat)}
            >
              <span>{String(idx + 1).padStart(2, '0')}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
}

'use client';

import { useEffect, useMemo, useRef } from 'react';
import gsap from 'gsap';
import { fromZUpTuple } from '@/lib/navigation';
import { useFocusTrap } from '@/lib/useFocusTrap';
import { useExperienceStore } from '@/store/useExperienceStore';
import { CloseIcon } from './Icons';
import { TableMarker } from './TableMarker';

function toSvgCoords(x: number, z: number): [number, number] {
  return [160 + x * 10.1, 30 + (z + 23) * 10.2];
}

function rectProps(x: number, z: number, w: number, h: number) {
  const [sx, sy] = toSvgCoords(x, z);
  return {
    x: sx,
    y: sy,
    width: w * 10.1,
    height: h * 10.2,
    rx: 2,
  };
}

export function FloorPlanDrawer() {
  const mapOpen = useExperienceStore((s) => s.mapOpen);
  const setMapOpen = useExperienceStore((s) => s.setMapOpen);
  const tables = useExperienceStore((s) => s.tables);
  const selectedTableId = useExperienceStore((s) => s.selectedTableId);
  const hoveredTableId = useExperienceStore((s) => s.hoveredTableId);
  const setHoveredTableId = useExperienceStore((s) => s.setHoveredTableId);
  const availability = useExperienceStore((s) => s.availability);
  const reservation = useExperienceStore((s) => s.reservation);
  const updateReservation = useExperienceStore((s) => s.updateReservation);
  const controller = useExperienceStore((s) => s.controller);

  const drawerRef = useRef<HTMLElement | null>(null);
  useFocusTrap(mapOpen, drawerRef, () => setMapOpen(false));

  const minDate = useMemo(() => {
    const today = new Date();
    const y = today.getFullYear();
    const m = String(today.getMonth() + 1).padStart(2, '0');
    const d = String(today.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
  }, []);

  useEffect(() => {
    if (!mapOpen || !drawerRef.current) return;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;

    const ctx = gsap.context(() => {
      gsap.fromTo(
        drawerRef.current,
        { opacity: 0.9, y: 12 },
        { opacity: 1, y: 0, duration: 0.22, ease: 'expo.out', clearProps: 'transform,opacity' },
      );
    }, drawerRef);

    return () => ctx.revert();
  }, [mapOpen]);

  const tableEntries = useMemo(() => {
    return Array.from(tables.entries()).map(([tableId, seats]) => {
      const [wx, , wz] = fromZUpTuple(seats[0].lookAt);
      const [sx, sy] = toSvgCoords(wx, wz);
      return { tableId, seats, sx, sy };
    });
  }, [tables]);

  if (!mapOpen) {
    return null;
  }

  const oceanPos = toSvgCoords(0, -24.1);
  const sunsetLabelPos = toSvgCoords(0, -21.2);
  const terraceLabelPos = toSvgCoords(0, -10.9);
  const windowLabelPos = toSvgCoords(-8.2, -6.25);
  const diningLabelPos = toSvgCoords(-7.6, 1.4);
  const entrancePos = toSvgCoords(0, 8.6);
  const barPos = toSvgCoords(-7.5, 5.65);
  const poolPos = toSvgCoords(0, -12.4);

  return (
    <section
      id="map"
      ref={drawerRef}
      className="drawer drawer-right"
      role="region"
      aria-label="Floor plan"
    >
      <div className="section-head">
        <div>
          <p className="eyebrow">01 · FLOOR PLAN</p>
          <h2>Select a table.</h2>
        </div>
        <button
          id="mapClose"
          type="button"
          className="icon-button"
          aria-label="Close floor plan"
          onClick={() => setMapOpen(false)}
        >
          <CloseIcon />
        </button>
      </div>

      <p className="panel-intro">
        Choose any table to inspect its sightline and reserve for your selected seating.
      </p>

      <div className="map-schedule-strip">
        <input
          type="date"
          aria-label="Availability date"
          min={minDate}
          value={reservation.date}
          onChange={(e) => updateReservation({ date: e.target.value, submittedSummary: null })}
        />
        <input
          type="time"
          aria-label="Availability time"
          value={reservation.time}
          onChange={(e) => updateReservation({ time: e.target.value, submittedSummary: null })}
        />
        <select
          aria-label="Party size"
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
      </div>

      <div className="map-status-line" role="status">
        {availability.status === 'loading' && (
          <span className="fineprint">Checking live table availability…</span>
        )}
        {availability.status === 'error' && (
          <span className="fineprint error-text">{availability.error}</span>
        )}
        {availability.status === 'ready' && !availability.restaurantOpen && (
          <span className="fineprint error-text">{availability.reason}</span>
        )}
        {availability.status === 'ready' && availability.restaurantOpen && (
          <span className="fineprint">
            {availability.summary.available} available · {availability.summary.reserved} reserved
            {availability.summary.unavailable > 0
              ? ` · ${availability.summary.unavailable} unavailable`
              : ''}
          </span>
        )}
      </div>

      <div className="map-frame">
        {tableEntries.length === 0 ? (
          <p className="fineprint" role="status">
            Floor plan coordinates are loading…
          </p>
        ) : (
          <svg
            id="floorplan"
            viewBox="0 0 320 370"
            aria-label="Interactive restaurant floor plan"
          >
            {/* Zones in Obsidian / Deep Forest / Slate architectural palette */}
            <rect {...rectProps(-14, -22.7, 28, 9)} fill="#1a2421" stroke="rgba(148,158,152,0.34)" strokeWidth={0.75} />
            <rect {...rectProps(-13, -13.5, 12, 2)} fill="#172d31" stroke="rgba(148,158,152,0.38)" strokeWidth={0.75} />
            <rect {...rectProps(1, -13.5, 12, 2)} fill="#172d31" stroke="rgba(148,158,152,0.38)" strokeWidth={0.75} />
            <rect {...rectProps(-13, -11.5, 26, 4.5)} fill="#1f2c27" stroke="rgba(182,161,131,0.34)" strokeWidth={0.75} />
            <rect {...rectProps(-13, -7, 26, 14)} fill="#18211e" stroke="rgba(182,161,131,0.34)" strokeWidth={0.75} />
            <rect {...rectProps(-12.3, 4.7, 9.6, 1.3)} fill="#2e2a23" stroke="rgba(182,161,131,0.45)" strokeWidth={0.75} />

            {/* Zone labels */}
            <text x={oceanPos[0]} y={oceanPos[1]} fill="#839187" textAnchor="middle" fontSize={7.5} letterSpacing={2.2} pointerEvents="none">
              OCEAN
            </text>
            <text x={sunsetLabelPos[0]} y={sunsetLabelPos[1]} fill="#839187" textAnchor="middle" fontSize={6.2} letterSpacing={1.8} opacity={0.85} pointerEvents="none">
              SUNSET DECK
            </text>
            <text x={terraceLabelPos[0]} y={terraceLabelPos[1]} fill="#839187" textAnchor="middle" fontSize={6.2} letterSpacing={1.8} opacity={0.85} pointerEvents="none">
              OCEAN TERRACE
            </text>
            <text x={windowLabelPos[0]} y={windowLabelPos[1]} fill="#B8A68A" textAnchor="middle" fontSize={5.8} letterSpacing={1.6} opacity={0.85} pointerEvents="none">
              WINDOW SEATING
            </text>
            <text x={diningLabelPos[0]} y={diningLabelPos[1]} fill="#839187" textAnchor="middle" fontSize={6.2} letterSpacing={1.8} opacity={0.85} pointerEvents="none">
              MAIN DINING
            </text>
            <text x={entrancePos[0]} y={entrancePos[1]} fill="#839187" textAnchor="middle" fontSize={7.5} letterSpacing={2.0} pointerEvents="none">
              ENTRANCE
            </text>
            <text x={barPos[0]} y={barPos[1]} fill="#B8A68A" textAnchor="middle" fontSize={6.8} letterSpacing={1.8} pointerEvents="none">
              THE BAR
            </text>
            <text x={poolPos[0]} y={poolPos[1]} fill="#839187" textAnchor="middle" fontSize={6.5} letterSpacing={1.8} pointerEvents="none">
              POOL
            </text>

            {/* Pool shimmer hairlines */}
            {[-12.8, -12.15].map((pz) =>
              [-12.3, 1.7].map((px) => {
                const [ax, ay] = toSvgCoords(px, pz);
                return (
                  <path
                    key={`${px}-${pz}`}
                    d={`M${ax} ${ay} h107`}
                    stroke="#91b0b0"
                    strokeWidth={0.5}
                    opacity={0.3}
                  />
                );
              }),
            )}

            {/* All 36 table markers with live availability */}
            {tableEntries.map((entry) => (
              <TableMarker
                key={entry.tableId}
                tableId={entry.tableId}
                seats={entry.seats}
                x={entry.sx}
                y={entry.sy}
                selected={selectedTableId === entry.tableId}
                hovered={hoveredTableId === entry.tableId}
                availability={availability.tablesById[entry.tableId]?.status ?? 'available'}
                onSelect={(seat) => void controller?.chooseSeat(seat)}
                onHover={setHoveredTableId}
              />
            ))}
          </svg>
        )}
      </div>

      <div className="legend">
        <span>
          <i className="legend-dot" aria-hidden="true" /> Available
        </span>
        <span>
          <i className="legend-dot reserved" aria-hidden="true" /> Reserved
        </span>
        <span>
          <i className="legend-dot selected" aria-hidden="true" /> Selected
        </span>
        <span>
          <i className="legend-dot unavailable" aria-hidden="true" /> Unavailable
        </span>
      </div>
      <p className="fineprint">
        Live availability · {availability.durationMinutes}-minute seating ({availability.timezone}).
      </p>
    </section>
  );
}

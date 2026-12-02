'use client';

import type { KeyboardEvent } from 'react';
import type { Seat, TableAvailabilityState } from '@/types/asthetics';

interface TableMarkerProps {
  tableId: number;
  seats: Seat[];
  x: number;
  y: number;
  selected: boolean;
  hovered: boolean;
  availability?: TableAvailabilityState;
  onSelect: (seat: Seat) => void;
  onHover: (tableId: number | null) => void;
}

const CHAIR_OFFSETS: ReadonlyArray<readonly [number, number]> = [
  [0, -10.5],
  [10.5, 0],
  [0, 10.5],
  [-10.5, 0],
];

export function TableMarker({
  tableId,
  seats,
  x,
  y,
  selected,
  hovered,
  availability = 'available',
  onSelect,
  onHover,
}: TableMarkerProps) {
  const leadSeat = seats[0];

  const handleKeyDown = (e: KeyboardEvent<SVGGElement>) => {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      onSelect(leadSeat);
    }
  };

  let chairFill = '#5c6b62';
  let tableFill = '#243B30';
  let tableStroke = 'rgba(242,239,231,0.34)';
  let textFill = '#F2EFE7';

  if (availability === 'reserved') {
    chairFill = '#6b4d49';
    tableFill = '#352220';
    tableStroke = 'rgba(217, 146, 134, 0.72)';
    textFill = '#F2DCD8';
  } else if (availability === 'unavailable') {
    chairFill = '#2b312d';
    tableFill = '#131815';
    tableStroke = 'rgba(131,145,135,0.26)';
    textFill = '#68736c';
  }

  if (hovered && !selected) {
    chairFill = '#B8A68A';
    tableFill = availability === 'reserved' ? '#472c2a' : '#2f5041';
    tableStroke = '#B8A68A';
  }

  if (selected) {
    chairFill = '#F2EFE7';
    tableFill = '#B8A68A';
    tableStroke = '#F2EFE7';
    textFill = '#101512';
  }

  const statusLabel =
    availability === 'reserved'
      ? 'Reserved'
      : availability === 'unavailable'
        ? 'Unavailable'
        : 'Available';

  return (
    <g
      className={`table-marker is-${availability}${selected ? ' is-selected' : ''}${hovered ? ' is-hovered' : ''}`}
      role="button"
      tabIndex={0}
      aria-label={`Table ${String(tableId).padStart(2, '0')}, ${leadSeat.zone}, ${statusLabel}`}
      aria-pressed={selected}
      onClick={() => onSelect(leadSeat)}
      onKeyDown={handleKeyDown}
      onMouseEnter={() => onHover(tableId)}
      onMouseLeave={() => onHover(null)}
      onFocus={() => onHover(tableId)}
      onBlur={() => onHover(null)}
    >
      {CHAIR_OFFSETS.map(([dx, dy], idx) => (
        <circle
          key={idx}
          cx={x + dx}
          cy={y + dy}
          r={1.9}
          fill={chairFill}
          opacity={selected || hovered ? 0.95 : 0.72}
          pointerEvents="none"
        />
      ))}
      <rect
        x={x - 8.5}
        y={y - 7.5}
        width={17}
        height={15}
        rx={5.5}
        fill={tableFill}
        stroke={tableStroke}
        strokeWidth={selected || hovered ? 1.35 : 0.8}
        strokeDasharray={availability === 'unavailable' && !selected ? '2 1.5' : undefined}
      />
      <text
        x={x}
        y={y + 2.8}
        textAnchor="middle"
        fill={textFill}
        fontSize={7.8}
        fontWeight={selected ? 600 : 500}
        pointerEvents="none"
      >
        {String(tableId).padStart(2, '0')}
      </text>
    </g>
  );
}

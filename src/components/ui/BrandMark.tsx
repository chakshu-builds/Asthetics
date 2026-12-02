'use client';

interface BrandMarkProps {
  variant?: 'hero' | 'mini';
  onClick?: () => void;
}

/**
 * Architectural coastal pavilion monogram:
 * Stepped portal arch framing an abstract "A" apex and coastal horizon line.
 */
function PavilionMonogram() {
  return (
    <svg
      className="brand-emblem"
      viewBox="0 0 44 44"
      fill="none"
      aria-hidden="true"
    >
      {/* Architectural portal arch */}
      <path
        d="M7 35V19C7 10.716 13.716 4 22 4C30.284 4 37 10.716 37 19V35"
        stroke="currentColor"
        strokeWidth="1.2"
      />
      {/* Inner recessed colonnade line */}
      <path
        d="M11.5 35V19.5C11.5 13.425 16.201 8.5 22 8.5C27.799 8.5 32.5 13.425 32.5 19.5V35"
        stroke="currentColor"
        strokeWidth="0.85"
        opacity="0.45"
      />
      {/* Architectural 'A' pavilion apex */}
      <path
        d="M15.5 31L22 14.5L28.5 31"
        stroke="var(--champagne)"
        strokeWidth="1.35"
        strokeLinecap="square"
        strokeLinejoin="miter"
      />
      {/* Champagne crossbar & coastal horizon */}
      <line
        x1="17.8"
        y1="24.5"
        x2="26.2"
        y2="24.5"
        stroke="var(--champagne)"
        strokeWidth="1.1"
      />
      <line
        x1="4"
        y1="35"
        x2="40"
        y2="35"
        stroke="currentColor"
        strokeWidth="1.1"
        opacity="0.7"
      />
      {/* Subtle coastal water reflection */}
      <line
        x1="12"
        y1="38.5"
        x2="32"
        y2="38.5"
        stroke="var(--champagne)"
        strokeWidth="0.9"
        opacity="0.55"
      />
    </svg>
  );
}

export function BrandMark({ variant = 'mini', onClick }: BrandMarkProps) {
  if (variant === 'hero') {
    return (
      <div className="loader-mark" aria-hidden="true">
        <PavilionMonogram />
      </div>
    );
  }

  return (
    <button
      type="button"
      className="brand"
      onClick={onClick}
      aria-label="THE ASTHETICS — Return to entrance"
    >
      <PavilionMonogram />
      <span className="brand-wordmark">
        <span className="brand-title">THE ASTHETICS</span>
        <span className="brand-sub">COASTAL PAVILION</span>
      </span>
    </button>
  );
}

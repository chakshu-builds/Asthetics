'use client';

interface BrandMarkProps {
  variant?: 'hero' | 'mini' | 'lockup';
  theme?: 'dark' | 'light';
  onClick?: () => void;
}

/**
 * Architectural coastal pavilion monogram:
 * Stepped portal arch framing an architectural 'A' apex over a coastal horizon & water reflection.
 */
export function PavilionMonogram({ theme = 'dark' }: { theme?: 'dark' | 'light' }) {
  const accent = theme === 'light' ? '#8F7A5B' : 'var(--champagne)';
  const secondary = theme === 'light' ? '#243B30' : 'var(--mist)';
  const primary = theme === 'light' ? '#101512' : 'currentColor';

  return (
    <svg
      className="brand-emblem"
      viewBox="0 0 48 48"
      fill="none"
      aria-hidden="true"
    >
      <path
        d="M9 37V20C9 12.82 14.82 7 22 7H26C33.18 7 39 12.82 39 20V37"
        stroke={primary}
        strokeWidth="1.35"
        strokeLinecap="square"
      />
      <path
        d="M13.5 37V20.5C13.5 15.806 17.306 12 22 12H26C30.694 12 34.5 15.806 34.5 20.5V37"
        stroke={secondary}
        strokeWidth="0.9"
        opacity="0.55"
      />
      <path
        d="M17.5 33L24 16.5L30.5 33"
        stroke={accent}
        strokeWidth="1.5"
        strokeLinecap="square"
        strokeLinejoin="miter"
      />
      <line
        x1="19.8"
        y1="27"
        x2="28.2"
        y2="27"
        stroke={accent}
        strokeWidth="1.2"
      />
      <line
        x1="5.5"
        y1="37"
        x2="42.5"
        y2="37"
        stroke={primary}
        strokeWidth="1.1"
        opacity="0.78"
      />
      <line
        x1="14"
        y1="40.5"
        x2="34"
        y2="40.5"
        stroke={accent}
        strokeWidth="0.95"
        opacity="0.55"
      />
    </svg>
  );
}

export function BrandMark({
  variant = 'mini',
  theme = 'dark',
  onClick,
}: BrandMarkProps) {
  if (variant === 'hero') {
    return (
      <div className="loader-mark" aria-hidden="true">
        <PavilionMonogram theme={theme} />
      </div>
    );
  }

  if (variant === 'lockup') {
    return (
      <div className={`brand brand-lockup brand-theme-${theme}`}>
        <PavilionMonogram theme={theme} />
        <span className="brand-wordmark">
          <span className="brand-title">THE ASTHETICS</span>
          <span className="brand-sub">COASTAL PAVILION</span>
        </span>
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
      <PavilionMonogram theme={theme} />
      <span className="brand-wordmark">
        <span className="brand-title">THE ASTHETICS</span>
        <span className="brand-sub">COASTAL PAVILION</span>
      </span>
    </button>
  );
}

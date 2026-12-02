'use client';

import { useEffect, useRef, useState } from 'react';
import { CaretDown, Check, MoonStars, Sun, SunHorizon } from '@phosphor-icons/react';
import { useExperienceStore } from '@/store/useExperienceStore';
import type { LightingMode } from '@/types/asthetics';

const ATMOSPHERE_OPTIONS: ReadonlyArray<{
  value: LightingMode;
  label: string;
  hint: string;
  Icon: typeof SunHorizon;
}> = [
  { value: 'sunset', label: 'Golden hour', hint: 'Warm coastal dusk', Icon: SunHorizon },
  { value: 'day', label: 'Daylight', hint: 'Bright midday sun', Icon: Sun },
  { value: 'night', label: 'After dark', hint: 'Lanterns & moonlight', Icon: MoonStars },
];

export function AtmosphereSelector() {
  const lighting = useExperienceStore((s) => s.lighting);
  const setLighting = useExperienceStore((s) => s.setLighting);
  const [open, setOpen] = useState(false);
  const wrapRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    window.addEventListener('mousedown', onDown);
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('mousedown', onDown);
      window.removeEventListener('keydown', onKey);
    };
  }, [open]);

  const current =
    ATMOSPHERE_OPTIONS.find((opt) => opt.value === lighting) ?? ATMOSPHERE_OPTIONS[0];
  const CurrentIcon = current.Icon;

  return (
    <div className="atmosphere-wrap" ref={wrapRef}>
      {/* Visually hidden select retained for automated keyboard/E2E compatibility */}
      <select
        id="lighting"
        aria-label="Atmosphere"
        value={lighting}
        onChange={(e) => setLighting(e.target.value as LightingMode)}
        style={{
          position: 'absolute',
          width: 1,
          height: 1,
          opacity: 0,
          pointerEvents: 'none',
        }}
        tabIndex={-1}
      >
        {ATMOSPHERE_OPTIONS.map((opt) => (
          <option key={opt.value} value={opt.value}>
            {opt.label}
          </option>
        ))}
      </select>

      <button
        type="button"
        className={`atmosphere-trigger ${open ? 'open' : ''}`}
        aria-haspopup="listbox"
        aria-expanded={open}
        title="Atmosphere"
        onClick={() => setOpen((v) => !v)}
      >
        <CurrentIcon size={15} weight="regular" />
        <span>{current.label}</span>
        <CaretDown size={12} className={`atmosphere-caret ${open ? 'rotated' : ''}`} />
      </button>

      {open && (
        <div className="atmosphere-menu" role="listbox" aria-label="Select atmosphere">
          {ATMOSPHERE_OPTIONS.map(({ value, label, hint, Icon }) => {
            const active = lighting === value;
            return (
              <button
                key={value}
                type="button"
                role="option"
                aria-selected={active}
                data-lighting={value}
                className={`atmosphere-option ${active ? 'active' : ''}`}
                onClick={() => {
                  setLighting(value);
                  setOpen(false);
                }}
              >
                <span className="atmosphere-opt-icon" aria-hidden="true">
                  <Icon size={15} weight={active ? 'fill' : 'regular'} />
                </span>
                <span className="atmosphere-opt-copy">
                  <strong>{label}</strong>
                  <small>{hint}</small>
                </span>
                {active && <Check size={14} weight="bold" className="atmosphere-check" />}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}

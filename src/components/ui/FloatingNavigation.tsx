'use client';

import { useExperienceStore } from '@/store/useExperienceStore';
import type { DiningZone } from '@/types/asthetics';
import { AtmosphereSelector } from './AtmosphereSelector';
import { BrandMark } from './BrandMark';
import { MapIcon } from './Icons';

const NAV_ZONES: ReadonlyArray<{ id: DiningZone; label: string }> = [
  { id: 'hall', label: 'Dining room' },
  { id: 'bar', label: 'The bar' },
  { id: 'terrace', label: 'Ocean terrace' },
  { id: 'sunset', label: 'Sunset deck' },
];

export function FloatingNavigation() {
  const activeZone = useExperienceStore((s) => s.activeZone);
  const mapOpen = useExperienceStore((s) => s.mapOpen);
  const loadPhase = useExperienceStore((s) => s.loadPhase);
  const controller = useExperienceStore((s) => s.controller);
  const setMapOpen = useExperienceStore((s) => s.setMapOpen);

  const disabled = loadPhase !== 'ready';

  return (
    <header className="masthead">
      <BrandMark variant="mini" onClick={() => void controller?.goToZone('arrival')} />

      <nav className="zone-nav" aria-label="Dining areas">
        {NAV_ZONES.map((zone) => {
          const active = activeZone === zone.id;
          return (
            <button
              key={zone.id}
              type="button"
              data-zone={zone.id}
              className={active ? 'zone-link active' : 'zone-link'}
              aria-current={active ? 'location' : undefined}
              disabled={disabled}
              onClick={() => void controller?.goToZone(zone.id)}
            >
              {zone.label}
            </button>
          );
        })}
      </nav>

      <div className="tools">
        <AtmosphereSelector />
        <button
          id="mapToggle"
          type="button"
          className={mapOpen ? 'pill-cta active' : 'pill-cta'}
          aria-expanded={mapOpen}
          aria-controls="map"
          disabled={disabled}
          onClick={() => setMapOpen(!mapOpen)}
        >
          <MapIcon />
          <span>Floor plan</span>
        </button>
      </div>
    </header>
  );
}

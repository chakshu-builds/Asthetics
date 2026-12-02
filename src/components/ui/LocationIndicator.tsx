'use client';

import { ZONE_LABELS } from '@/lib/navigation';
import { useExperienceStore } from '@/store/useExperienceStore';

export function LocationIndicator() {
  const activeZone = useExperienceStore((s) => s.activeZone);

  return (
    <div className="location-pill">
      <span className="dot" aria-hidden="true" />
      <span id="location">{ZONE_LABELS[activeZone]}</span>
    </div>
  );
}

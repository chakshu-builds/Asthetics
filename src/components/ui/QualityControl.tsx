'use client';

import { useExperienceStore } from '@/store/useExperienceStore';

export function QualityControl() {
  const quality = useExperienceStore((s) => s.quality);
  const toggleQuality = useExperienceStore((s) => s.toggleQuality);

  return (
    <button
      id="quality"
      type="button"
      className="util-action settings-toggle-btn"
      onClick={toggleQuality}
      aria-pressed={quality === 'high'}
      aria-label={`Rendering quality: ${quality}. Activate to switch mode.`}
    >
      <span>Atmosphere &amp; Shadows</span>
      <span className="settings-value">{quality === 'high' ? 'High' : 'Standard'}</span>
    </button>
  );
}

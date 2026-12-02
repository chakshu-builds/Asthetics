'use client';

import { useExperienceStore } from '@/store/useExperienceStore';

export function QualityControl() {
  const quality = useExperienceStore((s) => s.quality);
  const toggleQuality = useExperienceStore((s) => s.toggleQuality);

  return (
    <button
      id="quality"
      type="button"
      className="util-action"
      onClick={toggleQuality}
      aria-pressed={quality === 'high'}
      aria-label={`Quality: ${quality}. Activate to switch mode.`}
    >
      Quality: {quality}
    </button>
  );
}

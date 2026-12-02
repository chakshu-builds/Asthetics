'use client';

import { useExperienceStore } from '@/store/useExperienceStore';

export function TourControl() {
  const touring = useExperienceStore((s) => s.touring);
  const controller = useExperienceStore((s) => s.controller);

  if (!touring) {
    return null;
  }

  return (
    <button
      id="stopTour"
      type="button"
      className="util-action util-tour-active"
      onClick={() => controller?.stopTour()}
    >
      <span className="tour-dot" aria-hidden="true" />
      Stop tour
    </button>
  );
}

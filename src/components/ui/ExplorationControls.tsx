'use client';

import { useExperienceStore } from '@/store/useExperienceStore';
import { HelpIcon } from './Icons';
import { LocationIndicator } from './LocationIndicator';
import { QualityControl } from './QualityControl';
import { TourControl } from './TourControl';

export function ExplorationControls() {
  const heroVisible = useExperienceStore((s) => s.heroVisible);
  const helpOpen = useExperienceStore((s) => s.helpOpen);
  const setHelpOpen = useExperienceStore((s) => s.setHelpOpen);

  return (
    <footer className={`exploration-footer${heroVisible ? ' is-quiet' : ''}`}>
      <LocationIndicator />

      <div className="foot-actions">
        <TourControl />
        <QualityControl />
        <button
          id="help"
          type="button"
          className={helpOpen ? 'util-action active' : 'util-action'}
          aria-controls="helpBox"
          aria-expanded={helpOpen}
          onClick={() => setHelpOpen(!helpOpen)}
        >
          <HelpIcon />
          <span>Controls</span>
        </button>
      </div>
    </footer>
  );
}

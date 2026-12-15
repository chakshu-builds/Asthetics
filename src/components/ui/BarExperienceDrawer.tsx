'use client';

import { useExperienceStore } from '@/store/useExperienceStore';
import { BAR_STOOLS, WINE_BOTTLES } from '@/lib/barExperience';
import { ArrowIcon, CloseIcon } from './Icons';

export function BarExperienceDrawer() {
  const activeZone = useExperienceStore((s) => s.activeZone);
  const heroVisible = useExperienceStore((s) => s.heroVisible);
  const mapOpen = useExperienceStore((s) => s.mapOpen);
  const seated = useExperienceStore((s) => s.seated);
  const selectedBarStool = useExperienceStore((s) => s.selectedBarStool);
  const selectedBottle = useExperienceStore((s) => s.selectedBottle);
  const controller = useExperienceStore((s) => s.controller);

  if (heroVisible || mapOpen || seated) {
    return null;
  }

  // Show compact Bar & Cellar quick-entry bar when standing in The Bar
  if (!selectedBarStool && !selectedBottle) {
    if (activeZone !== 'bar') return null;
    return (
      <aside className="bar-quick-dock" aria-label="Bar and cellar actions">
        <button
          id="sitBarBtn"
          type="button"
          className="pill-cta"
          onClick={() => void controller?.sitAtBar(BAR_STOOLS[2])}
        >
          <span>Sit at the bar</span>
        </button>
        <button
          id="inspectCellarBtn"
          type="button"
          className="pill-cta active"
          onClick={() => void controller?.inspectBottle(WINE_BOTTLES[0])}
        >
          <span>Inspect cellar bottles</span>
        </button>
      </aside>
    );
  }

  const currentIdx = selectedBottle
    ? WINE_BOTTLES.findIndex((b) => b.id === selectedBottle.id)
    : -1;
  const prevBottle =
    currentIdx >= 0
      ? WINE_BOTTLES[(currentIdx - 1 + WINE_BOTTLES.length) % WINE_BOTTLES.length]
      : WINE_BOTTLES[WINE_BOTTLES.length - 1];
  const nextBottle =
    currentIdx >= 0
      ? WINE_BOTTLES[(currentIdx + 1) % WINE_BOTTLES.length]
      : WINE_BOTTLES[0];

  return (
    <section
      id="barPanel"
      className="drawer drawer-right"
      role="region"
      aria-label={selectedBottle ? 'Wine bottle inspection' : 'Bar seating'}
    >
      <div className="section-head">
        <div>
          <p className="eyebrow">
            {selectedBottle ? selectedBottle.code : 'THE BAR · EXPLORATORY SEATING'}
          </p>
          <h2>{selectedBottle ? selectedBottle.name : selectedBarStool?.label}</h2>
        </div>
        <button
          id="barStand"
          type="button"
          className="icon-button"
          aria-label="Return to bar floor"
          onClick={() => void controller?.standUp()}
        >
          <CloseIcon />
        </button>
      </div>

      {selectedBottle ? (
        <div className="bar-tasting-card">
          <div className="bar-tasting-meta">
            <span>{selectedBottle.vintage}</span>
            <span className="meta-dot" aria-hidden="true">
              ·
            </span>
            <span>{selectedBottle.varietal}</span>
          </div>
          <p className="bar-tasting-region">{selectedBottle.region}</p>
          <p className="panel-intro">{selectedBottle.notes}</p>
          <div className="bar-pairing-box">
            <span className="eyebrow">CHEF PAIRING</span>
            <p>{selectedBottle.pairing}</p>
          </div>
          <div className="booking-actions">
            <button
              id="prevBottleBtn"
              type="button"
              className="arch-secondary"
              onClick={() => void controller?.inspectBottle(prevBottle)}
            >
              Previous bottle
            </button>
            <button
              id="nextBottleBtn"
              type="button"
              className="arch-secondary"
              onClick={() => void controller?.inspectBottle(nextBottle)}
            >
              <span>Next bottle</span>
              <ArrowIcon />
            </button>
          </div>
          <button
            type="button"
            className="arch-primary full-width"
            onClick={() => void controller?.sitAtBar(BAR_STOOLS[2])}
          >
            <span>Take a seat at the bar</span>
            <ArrowIcon />
          </button>
        </div>
      ) : (
        <div className="bar-tasting-card">
          <p className="panel-intro">
            Seated at the honed marble counter overlooking the backlit walnut cellar. Select any
            bar seat or inspect a curated bottle from the shelves.
          </p>
          <div className="seat-pills" role="group" aria-label="Bar seats">
            {BAR_STOOLS.map((stool) => {
              const active = selectedBarStool?.id === stool.id;
              return (
                <button
                  key={stool.id}
                  type="button"
                  className={active ? 'seat-pill active' : 'seat-pill'}
                  onClick={() => void controller?.sitAtBar(stool)}
                >
                  0{stool.id}
                </button>
              );
            })}
          </div>
          <button
            id="barInspectFirstBottle"
            type="button"
            className="arch-primary full-width"
            onClick={() => void controller?.inspectBottle(WINE_BOTTLES[0])}
          >
            <span>Inspect cellar bottle</span>
            <ArrowIcon />
          </button>
        </div>
      )}
    </section>
  );
}

'use client';

import dynamic from 'next/dynamic';
import Link from 'next/link';
import { useExperienceStore } from '@/store/useExperienceStore';
import { ArrivalHero } from './ArrivalHero';
import { BarExperienceDrawer } from './BarExperienceDrawer';
import { ExplorationControls } from './ExplorationControls';
import { FloatingNavigation } from './FloatingNavigation';
import { FloorPlanDrawer } from './FloorPlanDrawer';
import { HelpPanel } from './HelpPanel';
import { LoadingExperience } from './LoadingExperience';
import { MobileMovementControls } from './MobileMovementControls';
import { ReservationDrawer } from './ReservationDrawer';
import { Toast } from './Toast';

const RestaurantCanvas = dynamic(
  () => import('@/components/scene/RestaurantCanvas'),
  { ssr: false },
);

export function AstheticsExperience() {
  const heroVisible = useExperienceStore((s) => s.heroVisible);
  const helpOpen = useExperienceStore((s) => s.helpOpen);
  const mapOpen = useExperienceStore((s) => s.mapOpen);
  const seated = useExperienceStore((s) => s.seated);
  const lowPerformanceFallback = useExperienceStore((s) => s.lowPerformanceFallback);
  const setLowPerformanceFallback = useExperienceStore((s) => s.setLowPerformanceFallback);
  const hasDrawer = helpOpen || mapOpen || seated;

  return (
    <div
      className={`experience-shell${heroVisible ? ' is-arrival' : ''}${
        helpOpen ? ' has-help' : ''
      }${hasDrawer ? ' has-drawer' : ''}`}
    >
      <Link href="/reserve" className="skip-to-reserve">
        Skip 3D &amp; reserve accessibly
      </Link>
      <RestaurantCanvas />
      <div className="scrim" aria-hidden="true" />
      <LoadingExperience />
      <FloatingNavigation />
      <ArrivalHero />
      <FloorPlanDrawer />
      <ReservationDrawer />
      <BarExperienceDrawer />
      <HelpPanel />
      <Toast />
      {lowPerformanceFallback && !heroVisible && (
        <div className="perf-fallback-banner" role="status" aria-live="polite">
          <span>3D performance is limited on this device.</span>
          <Link href="/reserve" className="perf-fallback-link">
            Reserve without 3D
          </Link>
          <button
            type="button"
            className="perf-fallback-dismiss"
            aria-label="Dismiss 3D performance notice"
            onClick={() => setLowPerformanceFallback(false)}
          >
            Dismiss
          </button>
        </div>
      )}
      <MobileMovementControls />
      <ExplorationControls />
    </div>
  );
}

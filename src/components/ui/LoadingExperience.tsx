'use client';

import { useEffect, useRef } from 'react';
import Link from 'next/link';
import gsap from 'gsap';
import { ArrowsClockwise } from '@phosphor-icons/react';
import { useExperienceStore } from '@/store/useExperienceStore';
import { BrandMark } from './BrandMark';

export function LoadingExperience() {
  const loadPhase = useExperienceStore((s) => s.loadPhase);
  const loadProgress = useExperienceStore((s) => s.loadProgress);
  const loadStatus = useExperienceStore((s) => s.loadStatus);
  const loadError = useExperienceStore((s) => s.loadError);
  const innerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (loadPhase === 'ready' || !innerRef.current) return;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const ctx = gsap.context(() => {
      gsap.fromTo(
        innerRef.current,
        { opacity: 0, y: 10 },
        { opacity: 1, y: 0, duration: 0.45, ease: 'power3.out', clearProps: 'transform,opacity' },
      );
    }, innerRef);
    return () => ctx.revert();
  }, [loadPhase]);

  if (loadPhase === 'ready') {
    return null;
  }

  return (
    <div
      id="loading"
      role="dialog"
      aria-modal="true"
      aria-label="Loading restaurant experience"
    >
      <div className="loader-panel" ref={innerRef}>
        <header className="loader-header">
          <BrandMark variant="hero" />
          <div className="loader-wordmark">THE ASTHETICS</div>
          <p className="loader-sub">COASTAL DINING PAVILION</p>
        </header>

        <div className="loader-progress-block">
          <div
            className="loading-track"
            role="progressbar"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={loadProgress}
            aria-label="3D pavilion preparation progress"
          >
            <div
              className="loading-fill"
              style={{ width: `${Math.max(4, loadProgress)}%` }}
            />
          </div>

          <div className="loader-meta">
            <p id="status" role="status" className={loadError ? 'status-error' : undefined}>
              {loadError ? `Unable to open pavilion: ${loadError}` : loadStatus}
            </p>
            {!loadError && <span className="loader-pct">{loadProgress}%</span>}
          </div>
        </div>

        <footer className="loader-footer">
          {loadError ? (
            <>
              <button
                type="button"
                className="loader-retry-btn"
                onClick={() => window.location.reload()}
              >
                <ArrowsClockwise size={14} weight="regular" />
                <span>Reload pavilion</span>
              </button>
              <Link href="/reserve" className="loader-reserve-link">
                Reserve without 3D
              </Link>
            </>
          ) : (
            <span className="loader-caption">36 Tables · 144 Seat Viewpoints</span>
          )}
        </footer>
      </div>
    </div>
  );
}

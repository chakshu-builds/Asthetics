'use client';

import { useEffect, useRef } from 'react';
import gsap from 'gsap';
import { useExperienceStore } from '@/store/useExperienceStore';
import { ArrowIcon, PlayIcon } from './Icons';

export function ArrivalHero() {
  const heroVisible = useExperienceStore((s) => s.heroVisible);
  const loadPhase = useExperienceStore((s) => s.loadPhase);
  const controller = useExperienceStore((s) => s.controller);

  const heroRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    if (!heroVisible || loadPhase !== 'ready' || !heroRef.current) return;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;

    const ctx = gsap.context(() => {
      gsap.fromTo(
        '.hero-reveal',
        { opacity: 0, y: 18 },
        {
          opacity: 1,
          y: 0,
          duration: 0.75,
          stagger: 0.09,
          ease: 'power3.out',
          clearProps: 'transform,opacity',
        },
      );
    }, heroRef);

    return () => ctx.revert();
  }, [heroVisible, loadPhase]);

  return (
    <>
      {heroVisible && (
        <main id="hero" ref={heroRef}>
          <div className="hero-kicker hero-reveal">
            <span>COASTAL PAVILION</span>
          </div>
          <h1 className="hero-reveal">
            The coast,
            <br />
            <em>framed.</em>
          </h1>
          <p className="hero-lead hero-reveal">
            Walk through the pavilion in shifting natural light and reserve your table by sightline.
          </p>
          <div className="hero-actions hero-reveal">
            <button
              id="enter"
              type="button"
              className="hero-pill-primary"
              disabled={loadPhase !== 'ready'}
              onClick={() => void controller?.goToZone('hall')}
            >
              <span>Enter the pavilion</span>
              <span className="pill-arrow-circle" aria-hidden="true">
                <ArrowIcon />
              </span>
            </button>
            <button
              id="tour"
              type="button"
              className="hero-pill-ghost"
              disabled={loadPhase !== 'ready'}
              onClick={() => void controller?.startTour()}
            >
              <PlayIcon />
              <span>Guided tour</span>
            </button>
          </div>
        </main>
      )}
    </>
  );
}

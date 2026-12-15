'use client';

import { useEffect, useRef } from 'react';
import gsap from 'gsap';
import {
  Armchair,
  CursorClick,
  HandGrabbing,
  SignOut,
} from '@phosphor-icons/react';
import { useFocusTrap } from '@/lib/useFocusTrap';
import { useExperienceStore } from '@/store/useExperienceStore';
import { CloseIcon } from './Icons';
import { QualityControl } from './QualityControl';

const CONTROL_ITEMS = [
  {
    icon: HandGrabbing,
    title: 'Look around',
    detail: 'Drag anywhere with mouse or touch.',
  },
  {
    icon: CursorClick,
    title: 'Walk the space',
    detail: 'Click any floor tile or use W A S D / arrow keys.',
  },
  {
    icon: Armchair,
    title: 'Preview & reserve',
    detail: 'Select a table directly or pick from the floor plan.',
  },
  {
    icon: SignOut,
    title: 'Stand up',
    detail: 'Close the table drawer or press Esc.',
  },
] as const;

export function HelpPanel() {
  const helpOpen = useExperienceStore((s) => s.helpOpen);
  const setHelpOpen = useExperienceStore((s) => s.setHelpOpen);
  const panelRef = useRef<HTMLElement | null>(null);
  useFocusTrap(helpOpen, panelRef, () => setHelpOpen(false));

  useEffect(() => {
    if (!helpOpen || !panelRef.current) return;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;

    const ctx = gsap.context(() => {
      gsap.fromTo(
        panelRef.current,
        { opacity: 0, x: -12 },
        { opacity: 1, x: 0, duration: 0.28, ease: 'expo.out', clearProps: 'transform,opacity' },
      );
    }, panelRef);

    return () => ctx.revert();
  }, [helpOpen]);

  if (!helpOpen) {
    return null;
  }

  return (
    <section
      id="helpBox"
      ref={panelRef}
      className="drawer drawer-left"
      role="region"
      aria-label="Exploration controls"
    >
      <div className="section-head">
        <div>
          <p className="eyebrow">NAVIGATION GUIDE</p>
          <h2>Explore freely.</h2>
        </div>
        <button
          id="helpClose"
          type="button"
          className="icon-button"
          aria-label="Close controls"
          onClick={() => setHelpOpen(false)}
        >
          <CloseIcon />
        </button>
      </div>

      <div className="help-list">
        {CONTROL_ITEMS.map(({ icon: Icon, title, detail }) => (
          <div key={title} className="help-row">
            <span className="help-icon-badge" aria-hidden="true">
              <Icon size={16} weight="regular" />
            </span>
            <div>
              <strong>{title}</strong>
              <span>{detail}</span>
            </div>
          </div>
        ))}
      </div>

      <div className="help-settings-divider">
        <span className="eyebrow">DISPLAY PREFERENCE</span>
        <QualityControl />
      </div>
    </section>
  );
}

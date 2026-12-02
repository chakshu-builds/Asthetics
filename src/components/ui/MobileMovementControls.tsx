'use client';

import type { PointerEvent } from 'react';
import { ArrowDown, ArrowLeft, ArrowRight, ArrowUp } from '@phosphor-icons/react';
import { useExperienceStore } from '@/store/useExperienceStore';

type MoveKey = 'w' | 'a' | 's' | 'd';

const PAD_KEYS: ReadonlyArray<{
  key: MoveKey;
  Icon: typeof ArrowLeft;
  label: string;
}> = [
  { key: 'a', Icon: ArrowLeft, label: 'Move left' },
  { key: 's', Icon: ArrowDown, label: 'Move backward' },
  { key: 'd', Icon: ArrowRight, label: 'Move right' },
];

export function MobileMovementControls() {
  const heroVisible = useExperienceStore((s) => s.heroVisible);
  const mapOpen = useExperienceStore((s) => s.mapOpen);
  const helpOpen = useExperienceStore((s) => s.helpOpen);
  const seated = useExperienceStore((s) => s.seated);
  const controller = useExperienceStore((s) => s.controller);

  if (heroVisible || mapOpen || helpOpen || seated) {
    return null;
  }

  const handlePress = (key: MoveKey) => (e: PointerEvent<HTMLButtonElement>) => {
    e.preventDefault();
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // Ignore synthetic events without capture
    }
    controller?.setMoveKey(key, true);
  };

  const handleRelease = (key: MoveKey) => () => {
    controller?.setMoveKey(key, false);
  };

  return (
    <div id="joystick" aria-label="Touch movement">
      <button
        type="button"
        className="pad-key"
        data-key="w"
        aria-label="Move forward"
        onPointerDown={handlePress('w')}
        onPointerUp={handleRelease('w')}
        onPointerCancel={handleRelease('w')}
        onLostPointerCapture={handleRelease('w')}
      >
        <ArrowUp size={16} weight="bold" />
      </button>
      <div className="joystick-row">
        {PAD_KEYS.map(({ key, Icon, label }) => (
          <button
            key={key}
            type="button"
            className="pad-key"
            data-key={key}
            aria-label={label}
            onPointerDown={handlePress(key)}
            onPointerUp={handleRelease(key)}
            onPointerCancel={handleRelease(key)}
            onLostPointerCapture={handleRelease(key)}
          >
            <Icon size={16} weight="bold" />
          </button>
        ))}
      </div>
    </div>
  );
}

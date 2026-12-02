'use client';

import type { ComponentProps } from 'react';
import {
  ArrowRight,
  CaretDown,
  Chair,
  Compass,
  MapTrifold,
  Play,
  SlidersHorizontal,
  SunHorizon,
  Users,
  X,
} from '@phosphor-icons/react';

type IconProps = Omit<ComponentProps<typeof ArrowRight>, 'weight'>;

export function ArrowIcon({ className = 'ico', size = 16, ...props }: IconProps) {
  return <ArrowRight weight="light" size={size} className={className} aria-hidden="true" {...props} />;
}

export function MapIcon({ className = 'ico', size = 16, ...props }: IconProps) {
  return <MapTrifold weight="light" size={size} className={className} aria-hidden="true" {...props} />;
}

export function SunIcon({ className = 'ico', size = 16, ...props }: IconProps) {
  return <SunHorizon weight="light" size={size} className={className} aria-hidden="true" {...props} />;
}

export function PlayIcon({ className = 'ico', size = 14, ...props }: IconProps) {
  return <Play weight="light" size={size} className={className} aria-hidden="true" {...props} />;
}

export function CloseIcon({ className = 'ico', size = 16, ...props }: IconProps) {
  return <X weight="light" size={size} className={className} aria-hidden="true" {...props} />;
}

export function CompassIcon({ className = 'ico', size = 15, ...props }: IconProps) {
  return <Compass weight="light" size={size} className={className} aria-hidden="true" {...props} />;
}

export function UsersIcon({ className = 'ico', size = 15, ...props }: IconProps) {
  return <Users weight="light" size={size} className={className} aria-hidden="true" {...props} />;
}

export function SeatIcon({ className = 'ico', size = 15, ...props }: IconProps) {
  return <Chair weight="light" size={size} className={className} aria-hidden="true" {...props} />;
}

export function ChevronIcon({ className = 'ico', size = 13, ...props }: IconProps) {
  return <CaretDown weight="light" size={size} className={className} aria-hidden="true" {...props} />;
}

export function HelpIcon({ className = 'ico', size = 15, ...props }: IconProps) {
  return <SlidersHorizontal weight="light" size={size} className={className} aria-hidden="true" {...props} />;
}

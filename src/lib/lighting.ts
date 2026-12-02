import type { LightingMode, Vec3Tuple } from '@/types/asthetics';

export interface LightingPresetConfig {
  id: LightingMode;
  label: string;
  zenith: string;
  horizon: string;
  sunColor: string;
  sunDir: Vec3Tuple;
  sunStrength: number;
  cloudStrength: number;
  sunLightIntensity: number;
  hemiSkyColor: string;
  hemiGroundColor: string;
  hemiIntensity: number;
  facadeFillColor: string;
  facadeFillIntensity: number;
  exposure: number;
  envIntensity: number;
  warmMultiplier: number;
  bloomIntensity: number;
  bloomThreshold: number;
}

export const LIGHTING_PRESETS: Record<LightingMode, LightingPresetConfig> = {
  sunset: {
    id: 'sunset',
    label: 'Golden hour',
    zenith: '#2b3d52',
    horizon: '#d8ab8a',
    sunColor: '#ffd1a3',
    sunDir: [-0.58, 0.24, -0.78],
    sunStrength: 0.85,
    cloudStrength: 0.44,
    sunLightIntensity: 1.85,
    hemiSkyColor: '#bfd0e0',
    hemiGroundColor: '#56473a',
    hemiIntensity: 0.48,
    facadeFillColor: '#e8d9c8',
    facadeFillIntensity: 0.34,
    exposure: 0.82,
    envIntensity: 0.44,
    warmMultiplier: 0.88,
    bloomIntensity: 0.11,
    bloomThreshold: 1.48,
  },
  day: {
    id: 'day',
    label: 'Daylight',
    zenith: '#2c689c',
    horizon: '#dbe6ec',
    sunColor: '#fff5e6',
    sunDir: [-0.47, 0.85, -0.25],
    sunStrength: 1.1,
    cloudStrength: 0.42,
    sunLightIntensity: 2.1,
    hemiSkyColor: '#d7e6f4',
    hemiGroundColor: '#695c4e',
    hemiIntensity: 0.65,
    facadeFillColor: '#f3efe8',
    facadeFillIntensity: 0.42,
    exposure: 0.78,
    envIntensity: 0.48,
    warmMultiplier: 0.26,
    bloomIntensity: 0.08,
    bloomThreshold: 1.55,
  },
  night: {
    id: 'night',
    label: 'After dark',
    zenith: '#091019',
    horizon: '#1e2c38',
    sunColor: '#8aa4c7',
    sunDir: [-0.55, 0.6, -0.75],
    sunStrength: 0.12,
    cloudStrength: 0.15,
    sunLightIntensity: 0.32,
    hemiSkyColor: '#4c6582',
    hemiGroundColor: '#211c17',
    hemiIntensity: 0.28,
    facadeFillColor: '#9fb4cb',
    facadeFillIntensity: 0.14,
    exposure: 0.98,
    envIntensity: 0.38,
    warmMultiplier: 1.35,
    bloomIntensity: 0.14,
    bloomThreshold: 1.32,
  },
};

export interface WarmPracticalLightSpec {
  position: Vec3Tuple;
  color: number;
  power: number;
  distance: number;
}

export const WARM_PRACTICAL_LIGHTS: readonly WarmPracticalLightSpec[] = [
  // Consolidated 4-light architectural practical rig (cuts PBR fragment light loops by 67%)
  { position: [0, 3.1, 0], color: 0xffcfa0, power: 42, distance: 14 },
  { position: [0, 2.8, 6.4], color: 0xffc78e, power: 34, distance: 12 },
  { position: [-7.6, 2.75, 5.1], color: 0xffbe7a, power: 28, distance: 8.5 },
  { position: [0, 0.75, -12.4], color: 0x6cd8e3, power: 22, distance: 11 },
];

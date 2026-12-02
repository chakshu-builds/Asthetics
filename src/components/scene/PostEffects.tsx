'use client';

import { Bloom, EffectComposer, ToneMapping } from '@react-three/postprocessing';
import { ToneMappingMode } from 'postprocessing';
import { LIGHTING_PRESETS } from '@/lib/lighting';
import type { LightingMode, QualityMode } from '@/types/asthetics';

interface PostEffectsProps {
  lighting: LightingMode;
  quality: QualityMode;
}

export function PostEffects({ lighting, quality }: PostEffectsProps) {
  if (quality !== 'high') {
    return null;
  }

  const preset = LIGHTING_PRESETS[lighting];

  return (
    <EffectComposer multisampling={0}>
      <Bloom
        mipmapBlur
        luminanceThreshold={preset.bloomThreshold}
        luminanceSmoothing={0.2}
        intensity={preset.bloomIntensity}
      />
      <ToneMapping mode={ToneMappingMode.ACES_FILMIC} />
    </EffectComposer>
  );
}

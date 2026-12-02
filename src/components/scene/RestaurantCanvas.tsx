'use client';

import { Component, useDeferredValue, useEffect, useState, type ReactNode } from 'react';
import Link from 'next/link';
import { Canvas } from '@react-three/fiber';
import * as THREE from 'three';
import { useExperienceStore } from '@/store/useExperienceStore';
import { SceneContent } from './SceneContent';

interface WebGLErrorBoundaryState {
  hasError: boolean;
  message: string;
}

class WebGLErrorBoundary extends Component<
  { children: ReactNode },
  WebGLErrorBoundaryState
> {
  state: WebGLErrorBoundaryState = { hasError: false, message: '' };

  static getDerivedStateFromError(error: Error): WebGLErrorBoundaryState {
    return {
      hasError: true,
      message: error.message || 'WebGL graphics context is unavailable.',
    };
  }

  componentDidCatch(error: Error) {
    useExperienceStore.getState().setLoadError(error.message || 'WebGL initialization failed.');
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="webgl-fallback" role="alert">
          <p className="eyebrow">3D VIEWPORT UNAVAILABLE</p>
          <h2>WebGL could not be initialized.</h2>
          <p>{this.state.message}</p>
          <Link href="/reserve" className="pill-cta" style={{ marginTop: '12px', textDecoration: 'none' }}>
            Reserve a table without 3D
          </Link>
        </div>
      );
    }
    return this.props.children;
  }
}

export default function RestaurantCanvas() {
  const rawQuality = useExperienceStore((s) => s.quality);
  const quality = useDeferredValue(rawQuality);
  const [isMobile] = useState(() =>
    typeof window !== 'undefined' &&
    window.matchMedia('(max-width: 768px), (pointer: coarse)').matches
  );
  const [tabHidden, setTabHidden] = useState(false);

  useEffect(() => {
    if (isMobile) {
      useExperienceStore.getState().setQuality('low');
    }
  }, [isMobile]);

  useEffect(() => {
    const onVisibility = () => setTabHidden(document.hidden);
    document.addEventListener('visibilitychange', onVisibility);
    return () => document.removeEventListener('visibilitychange', onVisibility);
  }, []);

  return (
    <WebGLErrorBoundary>
      <div
        className="canvas-stage"
        role="region"
        aria-label="Interactive 3D view of The Asthetics restaurant"
      >
        <Canvas
          frameloop={tabHidden ? 'demand' : 'always'}
          shadows={!isMobile && quality === 'high'}
          dpr={isMobile ? [0.75, 1] : quality === 'high' ? [1, 1.25] : 1}
          camera={{ fov: 57, near: 0.045, far: isMobile ? 160 : 350, position: [0, 2.5, 29] }}
          gl={{
            antialias: !isMobile,
            powerPreference: 'high-performance',
            toneMapping: THREE.ACESFilmicToneMapping,
            toneMappingExposure: 1.04,
            outputColorSpace: THREE.SRGBColorSpace,
          }}
        >
          <SceneContent isMobile={isMobile} />
        </Canvas>
      </div>
    </WebGLErrorBoundary>
  );
}

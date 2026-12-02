'use client';

import { useEffect, useRef } from 'react';
import * as THREE from 'three';
import { useThree } from '@react-three/fiber';
import { HDRLoader } from 'three/examples/jsm/loaders/HDRLoader.js';
import { LIGHTING_PRESETS } from '@/lib/lighting';
import { useExperienceStore } from '@/store/useExperienceStore';
import type { LightingMode } from '@/types/asthetics';

const FALLBACK_VERTEX_SHADER = /* glsl */ `
varying vec3 vWorldPos;
void main() {
  vWorldPos = position;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;

const FALLBACK_FRAGMENT_SHADER = /* glsl */ `
varying vec3 vWorldPos;
uniform vec3 zenith;
uniform vec3 horizon;
uniform vec3 sunColor;
uniform vec3 sunDir;
uniform float sunStrength;

void main() {
  vec3 d = normalize(vWorldPos);
  float h = max(d.y, 0.0);
  vec3 c = mix(horizon, zenith, pow(h, 0.52));
  float s = max(dot(d, sunDir), 0.0);
  c += sunColor * sunStrength * (0.22 * pow(s, 12.0) + 1.2 * pow(s, 220.0));
  gl_FragColor = vec4(c, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;

const HDRI_URLS: Record<LightingMode, string> = {
  sunset: '/hdris/sunset.hdr',
  day: '/hdris/day.hdr',
  night: '/hdris/night.hdr',
};

const HDRI_ROTATION_Y: Record<LightingMode, number> = {
  sunset: THREE.MathUtils.degToRad(52),
  day: THREE.MathUtils.degToRad(45),
  night: THREE.MathUtils.degToRad(95),
};

const HDRI_BG_INTENSITY: Record<LightingMode, number> = {
  sunset: 0.42,
  day: 0.58,
  night: 0.62,
};

interface CachedHdriEntry {
  bgTexture: THREE.DataTexture;
  envTarget: THREE.WebGLRenderTarget;
}

interface SkyDomeProps {
  lighting: LightingMode;
}

export function SkyDome({ lighting }: SkyDomeProps) {
  const getThree = useThree((state) => state.get);
  const hostGroupRef = useRef<THREE.Group | null>(null);
  const stateRef = useRef<{
    geometry: THREE.SphereGeometry;
    material: THREE.ShaderMaterial;
    skyMesh: THREE.Mesh;
    pmrem: THREE.PMREMGenerator;
    fallbackEnvTarget: THREE.WebGLRenderTarget | null;
    hdriCache: Partial<Record<LightingMode, CachedHdriEntry>>;
    activeReqId: number;
  } | null>(null);

  useEffect(() => {
    const { gl, scene } = getThree();
    const hostGroup = hostGroupRef.current;
    if (!hostGroup) return;

    const geometry = new THREE.SphereGeometry(160, 32, 16);
    const material = new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      toneMapped: true,
      uniforms: {
        zenith: { value: new THREE.Color(LIGHTING_PRESETS.sunset.zenith) },
        horizon: { value: new THREE.Color(LIGHTING_PRESETS.sunset.horizon) },
        sunColor: { value: new THREE.Color(LIGHTING_PRESETS.sunset.sunColor) },
        sunDir: { value: new THREE.Vector3(...LIGHTING_PRESETS.sunset.sunDir).normalize() },
        sunStrength: { value: LIGHTING_PRESETS.sunset.sunStrength },
      },
      vertexShader: FALLBACK_VERTEX_SHADER,
      fragmentShader: FALLBACK_FRAGMENT_SHADER,
    });

    const skyMesh = new THREE.Mesh(geometry, material);
    skyMesh.frustumCulled = false;
    skyMesh.renderOrder = -10;
    skyMesh.name = 'CoastalSkyFallback';
    hostGroup.add(skyMesh);

    const pmrem = new THREE.PMREMGenerator(gl);
    pmrem.compileEquirectangularShader();

    const envScene = new THREE.Scene();
    envScene.add(new THREE.Mesh(geometry, material));
    const fallbackEnvTarget = pmrem.fromScene(envScene, 0.04, 0.1, 250);
    scene.environment = fallbackEnvTarget.texture;
    scene.environmentIntensity = LIGHTING_PRESETS[useExperienceStore.getState().lighting].envIntensity;

    const st = {
      geometry,
      material,
      skyMesh,
      pmrem,
      fallbackEnvTarget,
      hdriCache: {} as Partial<Record<LightingMode, CachedHdriEntry>>,
      activeReqId: 0,
    };
    stateRef.current = st;

    return () => {
      st.activeReqId += 1;
      hostGroup.remove(skyMesh);
      scene.background = null;
      scene.environment = null;
      fallbackEnvTarget.dispose();
      Object.values(st.hdriCache).forEach((entry) => {
        if (!entry) return;
        entry.bgTexture.dispose();
        entry.envTarget.dispose();
      });
      pmrem.dispose();
      envScene.clear();
      geometry.dispose();
      material.dispose();
      stateRef.current = null;
    };
  }, [getThree]);

  useEffect(() => {
    const st = stateRef.current;
    if (!st) return;
    const { scene } = getThree();
    const preset = LIGHTING_PRESETS[lighting];
    const reqId = ++st.activeReqId;

    // Update instant fallback uniforms & target IBL intensity immediately
    st.material.uniforms.zenith.value.set(preset.zenith);
    st.material.uniforms.horizon.value.set(preset.horizon);
    st.material.uniforms.sunColor.value.set(preset.sunColor);
    st.material.uniforms.sunDir.value.set(...preset.sunDir).normalize();
    st.material.uniforms.sunStrength.value = preset.sunStrength;
    scene.environmentIntensity = preset.envIntensity;

    const applyEntry = (entry: CachedHdriEntry) => {
      st.skyMesh.visible = false;
      scene.background = entry.bgTexture;
      scene.backgroundRotation.set(0, HDRI_ROTATION_Y[lighting], 0);
      scene.backgroundIntensity = HDRI_BG_INTENSITY[lighting];
      scene.environment = entry.envTarget.texture;
      scene.environmentRotation.set(0, HDRI_ROTATION_Y[lighting], 0);
      scene.environmentIntensity = preset.envIntensity;
    };

    const cached = st.hdriCache[lighting];
    if (cached) {
      applyEntry(cached);
      return;
    }

    const loader = new HDRLoader();
    loader.load(
      HDRI_URLS[lighting],
      (tex) => {
        if (st.activeReqId !== reqId) {
          tex.dispose();
          return;
        }
        tex.mapping = THREE.EquirectangularReflectionMapping;
        tex.needsUpdate = true;
        const envTarget = st.pmrem.fromEquirectangular(tex);
        const entry: CachedHdriEntry = { bgTexture: tex, envTarget };
        st.hdriCache[lighting] = entry;
        applyEntry(entry);
      },
      undefined,
      () => {
        // Retain graceful procedural fallback if offline/blocked
        if (st.activeReqId === reqId) {
          st.skyMesh.visible = true;
          scene.background = null;
        }
      },
    );
  }, [getThree, lighting]);

  return <group ref={hostGroupRef} />;
}

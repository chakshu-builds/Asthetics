import * as THREE from 'three';

/**
 * Generates a tileable multi-harmonic normal map for coastal water and twin reflecting pools.
 */
export function createWaterNormalTexture(size = 256): THREE.DataTexture {
  const bytes = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const u = (x / size) * Math.PI * 2;
      const v = (y / size) * Math.PI * 2;

      const dx =
        0.18 * Math.cos(3 * u + 2 * v) +
        0.09 * Math.cos(7 * u - 3 * v) +
        0.045 * Math.cos(11 * u + 5 * v) -
        0.03 * Math.sin(2 * u - 9 * v);
      const dy =
        0.16 * Math.cos(3 * u + 2 * v) -
        0.08 * Math.cos(7 * u - 3 * v) +
        0.04 * Math.sin(5 * u + 11 * v) +
        0.035 * Math.cos(9 * u - 2 * v);

      const idx = (y * size + x) * 4;
      bytes[idx] = Math.max(0, Math.min(255, Math.round(128 + dx * 127)));
      bytes[idx + 1] = Math.max(0, Math.min(255, Math.round(128 + dy * 127)));
      bytes[idx + 2] = 246;
      bytes[idx + 3] = 255;
    }
  }

  const texture = new THREE.DataTexture(bytes, size, size);
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.magFilter = THREE.LinearFilter;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.generateMipmaps = true;
  texture.needsUpdate = true;
  return texture;
}

const WATER_VERTEX_SHADER = /* glsl */ `
varying vec3 vWorldPos;

void main() {
  vec4 worldPosition = modelMatrix * vec4(position, 1.0);
  vWorldPos = worldPosition.xyz;
  gl_Position = projectionMatrix * viewMatrix * worldPosition;
}
`;

const WATER_FRAGMENT_SHADER = /* glsl */ `
varying vec3 vWorldPos;

uniform float uTime;
uniform float uIsPool;
uniform vec3 uZenith;
uniform vec3 uHorizon;
uniform vec3 uSunDir;
uniform vec3 uSunColor;
uniform float uSunStrength;
uniform vec3 uDeepColor;
uniform vec3 uShallowColor;

vec3 computeWaveNormal(vec2 p, float t, float isPool) {
  float scale = mix(1.0, 2.2, isPool);
  float amp = mix(0.032, 0.012, isPool);

  float w1 = sin(dot(p * scale, vec2(0.42, 0.78)) + t * 0.85);
  float w2 = sin(dot(p * scale, vec2(-0.63, 0.51)) - t * 1.12);
  float w3 = sin(dot(p * scale, vec2(0.95, -0.34)) + t * 1.48);
  float w4 = sin(dot(p * scale, vec2(1.45, 1.25)) - t * 1.85);

  float dx =
    0.42 * cos(dot(p * scale, vec2(0.42, 0.78)) + t * 0.85) * 1.0 +
    (-0.63) * cos(dot(p * scale, vec2(-0.63, 0.51)) - t * 1.12) * 0.65 +
    0.95 * cos(dot(p * scale, vec2(0.95, -0.34)) + t * 1.48) * 0.38 +
    1.45 * cos(dot(p * scale, vec2(1.45, 1.25)) - t * 1.85) * 0.22;

  float dz =
    0.78 * cos(dot(p * scale, vec2(0.42, 0.78)) + t * 0.85) * 1.0 +
    0.51 * cos(dot(p * scale, vec2(-0.63, 0.51)) - t * 1.12) * 0.65 +
    (-0.34) * cos(dot(p * scale, vec2(0.95, -0.34)) + t * 1.48) * 0.38 +
    1.25 * cos(dot(p * scale, vec2(1.45, 1.25)) - t * 1.85) * 0.22;

  float rippleBias = 0.02 * (w1 + w2 + w3 + w4);
  return normalize(vec3(-dx * amp, 1.0 + rippleBias * 0.02, -dz * amp));
}

void main() {
  vec3 V = normalize(cameraPosition - vWorldPos);
  vec3 N = computeWaveNormal(vWorldPos.xz, uTime, uIsPool);
  vec3 L = normalize(uSunDir);

  float ndotv = max(dot(N, V), 0.001);
  float fresnel = 0.025 + 0.975 * pow(1.0 - ndotv, 4.5);

  vec3 R = reflect(-V, N);
  float skyGrad = pow(clamp(R.y, 0.0, 1.0), 0.55);
  vec3 skyReflect = mix(uHorizon, uZenith, skyGrad);

  // Subtle depth / sun-scattering tint
  float scatter = pow(max(dot(V, -L), 0.0), 3.0) * 0.25;
  vec3 waterBody = mix(uDeepColor, uShallowColor, clamp(0.28 + scatter, 0.0, 1.0));

  vec3 color = mix(waterBody, skyReflect, clamp(fresnel * 0.88, 0.06, 0.92));

  // Crisp coastal sun specular path
  vec3 H = normalize(L + V);
  float specTight = pow(max(dot(N, H), 0.0), mix(260.0, 420.0, uIsPool));
  float specSoft = pow(max(dot(N, H), 0.0), 28.0);
  color += uSunColor * uSunStrength * (specTight * 1.35 + specSoft * 0.14);

  // Atmospheric horizon blend for open ocean (no hard model boundary)
  if (uIsPool < 0.5) {
    float dist = length(vWorldPos.xz - cameraPosition.xz);
    float horizonMist = smoothstep(42.0, 148.0, dist);
    color = mix(color, uHorizon, horizonMist * 0.94);
  }

  gl_FragColor = vec4(color, mix(0.98, 0.86, uIsPool));
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;

export interface CoastalWaterUniforms {
  [uniform: string]: THREE.IUniform<unknown>;
  uTime: THREE.IUniform<number>;
  uIsPool: THREE.IUniform<number>;
  uZenith: THREE.IUniform<THREE.Color>;
  uHorizon: THREE.IUniform<THREE.Color>;
  uSunDir: THREE.IUniform<THREE.Vector3>;
  uSunColor: THREE.IUniform<THREE.Color>;
  uSunStrength: THREE.IUniform<number>;
  uDeepColor: THREE.IUniform<THREE.Color>;
  uShallowColor: THREE.IUniform<THREE.Color>;
}

export function createCoastalWaterMaterial(isPool: boolean): THREE.ShaderMaterial {
  const uniforms: CoastalWaterUniforms = {
    uTime: { value: 0 },
    uIsPool: { value: isPool ? 1.0 : 0.0 },
    uZenith: { value: new THREE.Color('#2b3d52') },
    uHorizon: { value: new THREE.Color('#d8ab8a') },
    uSunDir: { value: new THREE.Vector3(-0.58, 0.24, -0.78).normalize() },
    uSunColor: { value: new THREE.Color('#ffd1a3') },
    uSunStrength: { value: 0.85 },
    uDeepColor: { value: new THREE.Color(isPool ? '#0f363c' : '#0b252e') },
    uShallowColor: { value: new THREE.Color(isPool ? '#1f5a62' : '#16454e') },
  };

  return new THREE.ShaderMaterial({
    uniforms,
    vertexShader: WATER_VERTEX_SHADER,
    fragmentShader: WATER_FRAGMENT_SHADER,
    transparent: isPool,
    depthWrite: !isPool,
    toneMapped: true,
  });
}

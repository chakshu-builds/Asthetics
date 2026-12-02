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

      // Four periodic directional harmonics keep tiling completely seamless.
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

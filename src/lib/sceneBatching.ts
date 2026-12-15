import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { Seat } from '@/types/asthetics';
import { fromZUpTuple } from '@/lib/navigation';
import { createCoastalWaterMaterial, createWaterNormalTexture } from '@/lib/water';
import { BAR_STOOLS, WINE_BOTTLES } from '@/lib/barExperience';

export interface PickProxyUserData {
  seat?: Seat;
  tableId?: number;
  barStoolId?: number;
  bottleId?: number;
}

export interface DoorEntry {
  mesh: THREE.Mesh;
  side: 'left' | 'right';
}

export interface EmissiveMaterialEntry {
  material: THREE.MeshStandardMaterial;
  baseIntensity: number;
  isCandle: boolean;
}

export interface BatchedSceneResult {
  group: THREE.Group;
  doors: DoorEntry[];
  water: THREE.Mesh[];
  waterMaterials: THREE.ShaderMaterial[];
  emissiveMaterials: EmissiveMaterialEntry[];
  foliage: THREE.Object3D[];
  waterNormalMap: THREE.DataTexture;
  occluders: THREE.Object3D[];
  pickables: THREE.Mesh[];
  materials: Set<THREE.Material>;
  geometries: Set<THREE.BufferGeometry>;
}

function tuneMaterialForCoastalPbr(material: THREE.Material, meshName: string): void {
  if (!(material instanceof THREE.MeshStandardMaterial)) return;
  const matName = material.name.toLowerCase();

  if (matName === 'glass' || matName.includes('glass005') || matName.includes('bottle002')) {
    material.roughness = Math.min(material.roughness, 0.08);
    material.envMapIntensity = 0.85;
    material.depthWrite = false;
  } else if (matName.includes('wine_bottles_01_glass')) {
    material.roughness = 0.14;
    material.envMapIntensity = 0.72;
    material.depthWrite = true;
  } else if (matName === 'warmglass') {
    material.color.set('#5a4b3d');
    material.roughness = 0.24;
    material.emissive.set('#e8b882');
    material.emissiveIntensity = 0.22;
    material.envMapIntensity = 0.9;
  } else if (matName === 'darkglass') {
    material.color.set('#182022');
    material.roughness = 0.1;
    material.envMapIntensity = 1.1;
  } else if (
    matName.includes('lamp_cover') ||
    matName.includes('modern_ceiling_globe') ||
    matName.includes('modern_ceiling_lamp_01_glass') ||
    matName === 'amber' ||
    matName === 'lamp' ||
    matName.includes('covewarmglow') ||
    matName.includes('warmlampshade') ||
    matName.includes('candleflame') ||
    matName.includes('architecturalfixture') ||
    matName.includes('illuminated signage')
  ) {
    material.emissiveIntensity = Math.min(Math.max(material.emissiveIntensity || 1.2, 1.05), 1.65);
  } else if (matName === 'gold' || matName === 'bronze' || matName === 'iron' || matName.includes('metal') || matName.includes('brass')) {
    material.envMapIntensity = 1.1;
  } else if (
    matName === 'walnut' ||
    matName === 'teak' ||
    matName === 'plaza' ||
    matName.includes('ceilingtimber') ||
    matName.includes('stonewarevase') ||
    matName.includes('veneer') ||
    matName.includes('travertine') ||
    matName.includes('marble') ||
    matName.includes('stone') ||
    matName.includes('gravel') ||
    matName.includes('pebble') ||
    matName.includes('concrete') ||
    matName.includes('basalt')
  ) {
    material.envMapIntensity = 0.92;
  } else if (matName.includes('linennapkin')) {
    material.envMapIntensity = 0.65;
  } else if (
    matName.includes('_leaves') ||
    matName.includes('shrub_') ||
    matName.includes('fern_') ||
    matName.includes('pachira') ||
    matName.includes('anthurium') ||
    matName.includes('calathea') ||
    matName.includes('potted_plant') ||
    matName.includes('coastalgrass') ||
    matName.includes('foliage')
  ) {
    material.alphaTest = 0.42;
    material.transparent = false;
    material.depthWrite = true;
    material.side = THREE.DoubleSide;
    material.roughness = Math.max(material.roughness, 0.55);
    material.envMapIntensity = 0.72;
  } else if (meshName.startsWith('Context_')) {
    material.envMapIntensity = 0.55;
  }
  if (material.aoMap) {
    material.aoMapIntensity = 0.85;
  }
  for (const tex of [
    material.map,
    material.normalMap,
    material.roughnessMap,
    material.metalnessMap,
    material.aoMap,
  ]) {
    if (tex && tex.anisotropy > 2) {
      tex.anisotropy = 2;
    }
  }
  material.needsUpdate = true;
}

export interface BatchedSceneOptions {
  disableTransmission?: boolean;
}

function getMaterialSignature(mat: THREE.Material): string | null {
  if (!(mat instanceof THREE.MeshStandardMaterial)) return null;
  const phys = mat as THREE.MeshPhysicalMaterial;
  const transmission = typeof phys.transmission === 'number' ? phys.transmission : 0;
  return [
    transmission > 0 ? 'phys' : 'std',
    mat.color.getHexString(),
    mat.emissive.getHexString(),
    mat.emissiveIntensity.toFixed(2),
    mat.roughness.toFixed(2),
    mat.metalness.toFixed(2),
    mat.transparent ? '1' : '0',
    mat.opacity.toFixed(2),
    mat.alphaTest.toFixed(2),
    mat.side,
    mat.depthWrite ? '1' : '0',
    mat.envMapIntensity.toFixed(2),
    mat.aoMapIntensity.toFixed(2),
    transmission.toFixed(2),
    mat.map?.uuid ?? '',
    mat.normalMap?.uuid ?? '',
    mat.roughnessMap?.uuid ?? '',
    mat.metalnessMap?.uuid ?? '',
    mat.aoMap?.uuid ?? '',
    mat.emissiveMap?.uuid ?? '',
  ].join('|');
}

function normalizeGeometryForBatch(
  geo: THREE.BufferGeometry,
  material: THREE.Material,
): void {
  const std = material as THREE.MeshStandardMaterial;
  if (!std.aoMap && geo.getAttribute('uv1')) {
    geo.deleteAttribute('uv1');
  }
  if (!std.normalMap && geo.getAttribute('tangent')) {
    geo.deleteAttribute('tangent');
  }
}

/**
 * Preserves V5/V6 static mesh batching while leaving sliding doors and animated water
 * separate, creating invisible seat/table raycast proxies, and calibrating PBR reflections.
 */
export function buildBatchedRestaurantScene(
  gltfScene: THREE.Object3D,
  seats: Seat[],
  options: BatchedSceneOptions = {},
): BatchedSceneResult {
  const { disableTransmission = false } = options;
  gltfScene.updateMatrixWorld(true);

  const group = new THREE.Group();
  group.name = 'TheAstheticsBatchedRoot';

  const doors: DoorEntry[] = [];
  const water: THREE.Mesh[] = [];
  const waterMaterials: THREE.ShaderMaterial[] = [];
  const emissiveMaterials: EmissiveMaterialEntry[] = [];
  const foliage: THREE.Object3D[] = [];
  const trackedEmissive = new Set<THREE.Material>();
  const occluders: THREE.Object3D[] = [];
  const pickables: THREE.Mesh[] = [];
  const materials = new Set<THREE.Material>();
  const geometries = new Set<THREE.BufferGeometry>();
  const canonicalMaterials = new Map<string, THREE.Material>();

  const waterNormalMap = createWaterNormalTexture(256);
  waterNormalMap.repeat.set(8, 8);

  const batches = new Map<
    string,
    { material: THREE.Material; groupName: string; geos: THREE.BufferGeometry[] }
  >();

  const instancesByKey = new Map<
    string,
    {
      sourceGeo: THREE.BufferGeometry;
      material: THREE.Material;
      cast: boolean;
      sampleName: string;
      matrices: THREE.Matrix4[];
    }
  >();

  gltfScene.traverse((obj) => {
    if (!(obj instanceof THREE.Mesh)) return;
    let mat = obj.material;
    if (Array.isArray(mat) || !mat) return;

    const name = obj.name || '';
    tuneMaterialForCoastalPbr(mat, name);

    if (
      disableTransmission &&
      mat instanceof THREE.MeshPhysicalMaterial &&
      mat.transmission > 0
    ) {
      const liteMat = new THREE.MeshStandardMaterial({
        name: mat.name,
        color: mat.color.clone(),
        roughness: Math.min(mat.roughness, 0.1),
        metalness: Math.max(mat.metalness, 0.1),
        transparent: true,
        opacity: 0.28,
        depthWrite: false,
        envMapIntensity: Math.max(mat.envMapIntensity, 1.2),
        side: mat.side,
      });
      mat.dispose();
      mat = liteMat;
    }

    const sig = getMaterialSignature(mat);
    if (sig) {
      const existing = canonicalMaterials.get(sig);
      if (existing) {
        if (existing !== mat) {
          mat.dispose();
          mat = existing;
        }
      } else {
        canonicalMaterials.set(sig, mat);
      }
    }

    const doorSide = obj.userData?.slidingDoor as 'left' | 'right' | undefined;
    if (doorSide === 'left' || doorSide === 'right') {
      const clonedGeo = obj.geometry.clone();
      clonedGeo.applyMatrix4(obj.matrixWorld);
      const doorMesh = new THREE.Mesh(clonedGeo, mat);
      doorMesh.name = name || `Door_${doorSide}`;
      doorMesh.castShadow = !mat.transparent;
      doorMesh.receiveShadow = true;
      doorMesh.userData.side = doorSide;
      doors.push({ mesh: doorMesh, side: doorSide });
      group.add(doorMesh);
      materials.add(mat);
      geometries.add(clonedGeo);
      return;
    }

    if (name.startsWith('Pool_Water') || name.startsWith('Site_Ocean')) {
      const clonedGeo = obj.geometry.clone();
      clonedGeo.applyMatrix4(obj.matrixWorld);
      const isPool = name.startsWith('Pool_Water');
      const waterMat = createCoastalWaterMaterial(isPool);
      const waterMesh = new THREE.Mesh(clonedGeo, waterMat);
      waterMesh.name = name;
      waterMesh.receiveShadow = false;
      water.push(waterMesh);
      waterMaterials.push(waterMat);
      group.add(waterMesh);
      materials.add(waterMat);
      geometries.add(clonedGeo);
      return;
    }

    if (name.startsWith('V3_CoastalGrass_')) {
      const clonedGeo = obj.geometry.clone();
      clonedGeo.applyMatrix4(obj.matrixWorld);
      const box = new THREE.Box3().setFromBufferAttribute(
        clonedGeo.getAttribute('position') as THREE.BufferAttribute,
      );
      const basePos = new THREE.Vector3(
        (box.min.x + box.max.x) * 0.5,
        box.min.y,
        (box.min.z + box.max.z) * 0.5,
      );
      clonedGeo.translate(-basePos.x, -basePos.y, -basePos.z);
      const grassMesh = new THREE.Mesh(clonedGeo, mat);
      grassMesh.name = name;
      grassMesh.position.copy(basePos);
      grassMesh.receiveShadow = true;
      foliage.push(grassMesh);
      group.add(grassMesh);
      materials.add(mat);
      geometries.add(clonedGeo);
      return;
    }

    if (mat instanceof THREE.MeshStandardMaterial && mat.emissiveIntensity > 0.05 && !trackedEmissive.has(mat)) {
      trackedEmissive.add(mat);
      emissiveMaterials.push({
        material: mat,
        baseIntensity: mat.emissiveIntensity,
        isCandle: mat.name.toLowerCase().includes('candleflame'),
      });
    }

    const groupName = name.split('_')[0] || 'Scene';
    const skipCastShadow =
      groupName === 'Site' ||
      /(_Cutlery_|_Glass_|_Plate_|_Napkin_|_Menu_|_Candle_|_Bowl_|_Cup_|_Saucer_|_Spoon_|_Fork_|_Knife_|^Bar_(Bottle|Spirit|Counter)|^Beach_Coastal|^Arrival_(PoolBasalt|Pebble|PlinthGravel|OuterGarden|PolishedPaving|PlazaFoundation)|Fern|Shrub|Anthurium|Calathea|Shell|Vase)/i.test(
        name,
      );
    const cast = !mat.transparent && !skipCastShadow;
    const instKey = `${obj.geometry.uuid}|${mat.uuid}|${cast ? 'cs' : 'ns'}|${mat.transparent ? 'tr' : 'op'}`;

    let instEntry = instancesByKey.get(instKey);
    if (!instEntry) {
      instEntry = {
        sourceGeo: obj.geometry,
        material: mat,
        cast,
        sampleName: name,
        matrices: [],
      };
      instancesByKey.set(instKey, instEntry);
    }
    instEntry.matrices.push(obj.matrixWorld.clone());
  });

  // Render repeated shared GLB meshes (count >= 2) via GPU InstancedMesh to minimize geometry clones & draw calls
  for (const entry of instancesByKey.values()) {
    const { sourceGeo, material, cast, sampleName, matrices } = entry;
    if (matrices.length >= 2) {
      const instGeo = sourceGeo.clone();
      normalizeGeometryForBatch(instGeo, material);
      const instMesh = new THREE.InstancedMesh(instGeo, material, matrices.length);
      instMesh.name = `Inst_${sampleName}`;
      instMesh.castShadow = cast;
      instMesh.receiveShadow = true;
      for (let i = 0; i < matrices.length; i++) {
        instMesh.setMatrixAt(i, matrices[i]);
      }
      instMesh.instanceMatrix.needsUpdate = true;
      instMesh.computeBoundingSphere();
      instMesh.matrixAutoUpdate = false;
      instMesh.updateMatrix();
      group.add(instMesh);
      occluders.push(instMesh);
      materials.add(material);
      geometries.add(instGeo);
    } else if (material.transparent) {
      for (const m of matrices) {
        const clonedGeo = sourceGeo.clone();
        clonedGeo.applyMatrix4(m);
        normalizeGeometryForBatch(clonedGeo, material);
        const transparentMesh = new THREE.Mesh(clonedGeo, material);
        transparentMesh.name = sampleName;
        group.add(transparentMesh);
        materials.add(material);
        geometries.add(clonedGeo);
      }
    } else {
      for (const m of matrices) {
        const clonedGeo = sourceGeo.clone();
        clonedGeo.applyMatrix4(m);
        normalizeGeometryForBatch(clonedGeo, material);
        const nonIndexed = clonedGeo.index ? clonedGeo.toNonIndexed() : clonedGeo;
        if (nonIndexed !== clonedGeo) {
          clonedGeo.dispose();
        }
        const groupName = sampleName.split('_')[0] || 'Scene';
        const attrKey = Object.keys(nonIndexed.attributes).sort().join(',');
        const batchKey = `${material.uuid}|${cast ? 'cs' : 'ns'}|${attrKey}`;
        let bEntry = batches.get(batchKey);
        if (!bEntry) {
          bEntry = { material, groupName: `${groupName}|${cast ? 'cs' : 'ns'}`, geos: [] };
          batches.set(batchKey, bEntry);
        }
        bEntry.geos.push(nonIndexed);
        materials.add(material);
      }
    }
  }

  for (const { material, groupName, geos } of batches.values()) {
    const [baseGroup, shadowTag] = groupName.split('|');
    const cast = shadowTag !== 'ns';
    const merged = mergeGeometries(geos, false);
    if (merged) {
      const mesh = new THREE.Mesh(merged, material);
      mesh.name = `Batch_${baseGroup}`;
      mesh.castShadow = cast;
      mesh.receiveShadow = true;
      mesh.matrixAutoUpdate = false;
      mesh.updateMatrix();
      group.add(mesh);
      occluders.push(mesh);
      geometries.add(merged);
      for (const g of geos) g.dispose();
    } else {
      for (const g of geos) {
        const mesh = new THREE.Mesh(g, material);
        mesh.castShadow = cast;
        mesh.receiveShadow = true;
        group.add(mesh);
        occluders.push(mesh);
        geometries.add(g);
      }
    }
  }

  // Create invisible raycast proxy hitboxes matching V5/V6 dimensions
  const proxyMat = new THREE.MeshBasicMaterial({ visible: false });
  materials.add(proxyMat);

  const seatGeo = new THREE.BoxGeometry(0.65, 1.08, 0.65);
  const tableGeo = new THREE.BoxGeometry(1.43, 0.22, 1.43);
  geometries.add(seatGeo);
  geometries.add(tableGeo);

  const tablesMap = new Map<number, Seat[]>();
  for (const seat of seats) {
    const existing = tablesMap.get(seat.tableId);
    if (existing) existing.push(seat);
    else tablesMap.set(seat.tableId, [seat]);

    const [sx, , sz] = fromZUpTuple(seat.position);
    const seatProxy = new THREE.Mesh(seatGeo, proxyMat);
    seatProxy.position.set(sx, 0.57, sz);
    seatProxy.userData = { seat } satisfies PickProxyUserData;
    group.add(seatProxy);
    pickables.push(seatProxy);
  }

  for (const [tableId, tableSeats] of tablesMap) {
    const [tx, , tz] = fromZUpTuple(tableSeats[0].lookAt);
    const tableProxy = new THREE.Mesh(tableGeo, proxyMat);
    tableProxy.position.set(tx, 0.79, tz);
    tableProxy.userData = { tableId } satisfies PickProxyUserData;
    group.add(tableProxy);
    pickables.push(tableProxy);
  }

  // Raycast proxies for interactive bar stools & curated wine bottles
  const stoolGeo = new THREE.BoxGeometry(0.62, 1.0, 0.62);
  const bottleGeo = new THREE.BoxGeometry(0.26, 0.42, 0.26);
  geometries.add(stoolGeo);
  geometries.add(bottleGeo);

  for (const stool of BAR_STOOLS) {
    const stoolProxy = new THREE.Mesh(stoolGeo, proxyMat);
    stoolProxy.position.set(stool.seatPos[0], 0.52, stool.seatPos[2]);
    stoolProxy.userData = { barStoolId: stool.id } satisfies PickProxyUserData;
    group.add(stoolProxy);
    pickables.push(stoolProxy);
  }

  for (const bottle of WINE_BOTTLES) {
    const bottleProxy = new THREE.Mesh(bottleGeo, proxyMat);
    bottleProxy.position.set(...bottle.position);
    bottleProxy.userData = { bottleId: bottle.id } satisfies PickProxyUserData;
    group.add(bottleProxy);
    pickables.push(bottleProxy);
  }

  return {
    group,
    doors,
    water,
    waterMaterials,
    emissiveMaterials,
    foliage,
    waterNormalMap,
    occluders,
    pickables,
    materials,
    geometries,
  };
}

export function disposeBatchedRestaurantScene(result: BatchedSceneResult): void {
  result.waterNormalMap.dispose();
  for (const geo of result.geometries) {
    geo.dispose();
  }
  for (const mat of result.materials) {
    const std = mat as THREE.MeshStandardMaterial;
    std.map?.dispose();
    std.normalMap?.dispose();
    std.roughnessMap?.dispose();
    std.metalnessMap?.dispose();
    std.aoMap?.dispose();
    std.emissiveMap?.dispose();
    mat.dispose();
  }
  result.group.clear();
}

export interface WaterAtmosphereState {
  zenith: THREE.Color;
  horizon: THREE.Color;
  sunDir: THREE.Vector3;
  sunColor: THREE.Color;
  sunStrength: number;
  warmMultiplier: number;
}

export function animateBatchedScene(
  result: BatchedSceneResult,
  doorOpen: number,
  elapsed: number,
  atmosphere?: WaterAtmosphereState,
): void {
  for (const door of result.doors) {
    door.mesh.position.x = doorOpen * (door.side === 'left' ? -1.25 : 1.25);
  }
  result.waterNormalMap.offset.set(elapsed * 0.024, elapsed * 0.013);

  for (const wmat of result.waterMaterials) {
    wmat.uniforms.uTime.value = elapsed;
    if (atmosphere) {
      (wmat.uniforms.uZenith.value as THREE.Color).copy(atmosphere.zenith);
      (wmat.uniforms.uHorizon.value as THREE.Color).copy(atmosphere.horizon);
      (wmat.uniforms.uSunDir.value as THREE.Vector3).copy(atmosphere.sunDir);
      (wmat.uniforms.uSunColor.value as THREE.Color).copy(atmosphere.sunColor);
      wmat.uniforms.uSunStrength.value = atmosphere.sunStrength;
    }
  }

  for (let i = 0; i < result.foliage.length; i++) {
    const f = result.foliage[i];
    f.rotation.z = Math.sin(elapsed * 1.25 + i * 1.7) * 0.022;
    f.rotation.x = Math.cos(elapsed * 0.95 + i * 1.1) * 0.015;
  }

  if (atmosphere) {
    const warmScale = THREE.MathUtils.clamp(atmosphere.warmMultiplier, 0.25, 1.5);
    for (const entry of result.emissiveMaterials) {
      const flicker = entry.isCandle
        ? 0.92 + 0.08 * Math.sin(elapsed * 7.3) * Math.cos(elapsed * 4.1)
        : 1.0;
      entry.material.emissiveIntensity = entry.baseIntensity * warmScale * flicker;
    }
  }
}

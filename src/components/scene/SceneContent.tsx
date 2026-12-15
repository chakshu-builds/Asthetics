'use client';

import { useCallback, useDeferredValue, useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { useFrame, useThree } from '@react-three/fiber';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/examples/jsm/loaders/DRACOLoader.js';
import {
  EYE_HEIGHT,
  INTRO_TARGET,
  ORIGIN_POSITION,
  ZONE_ANCHORS,
  fromZUpTuple,
  getZoneFromPosition,
  makeNavigation,
  shouldDoorsOpen,
  type NavigationEngine,
} from '@/lib/navigation';
import { LIGHTING_PRESETS, WARM_PRACTICAL_LIGHTS } from '@/lib/lighting';
import {
  animateBatchedScene,
  buildBatchedRestaurantScene,
  disposeBatchedRestaurantScene,
  type BatchedSceneResult,
  type PickProxyUserData,
} from '@/lib/sceneBatching';
import { useExperienceStore } from '@/store/useExperienceStore';
import { BAR_STOOLS, WINE_BOTTLES, type BarStoolSpec, type WineBottleSpec } from '@/lib/barExperience';
import { isEscapeKey, mapKeyCode } from '@/lib/keyboard';
import type { DiningZone, Seat, SeatCoordinatesPayload } from '@/types/asthetics';
import { SkyDome } from './SkyDome';
import { PostEffects } from './PostEffects';

interface WalkingState {
  points: THREE.Vector3[];
  resolve: (completed: boolean) => void;
}

interface TransitionState {
  p0: THREE.Vector3;
  p1: THREE.Vector3;
  q0: THREE.Quaternion;
  q1: THREE.Quaternion;
  elapsed: number;
  ms: number;
  resolve: (completed: boolean) => void;
}

function lookAtQuat(from: THREE.Vector3, to: THREE.Vector3): THREE.Quaternion {
  return new THREE.Quaternion().setFromRotationMatrix(
    new THREE.Matrix4().lookAt(from, to, new THREE.Vector3(0, 1, 0)),
  );
}

function prefersReducedMotion(): boolean {
  if (typeof window === 'undefined') return false;
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

export function SceneContent({ isMobile = false }: { isMobile?: boolean }) {
  const getThree = useThree((state) => state.get);
  const lighting = useExperienceStore((s) => s.lighting);
  const rawQuality = useExperienceStore((s) => s.quality);
  const quality = useDeferredValue(rawQuality);
  const hoveredTableId = useExperienceStore((s) => s.hoveredTableId);
  const selectedTableId = useExperienceStore((s) => s.selectedTableId);
  const tables = useExperienceStore((s) => s.tables);

  const [batchedGroup, setBatchedGroup] = useState<THREE.Group | null>(null);
  const [adaptiveEffectsOff, setAdaptiveEffectsOff] = useState(false);
  const sunLightRef = useRef<THREE.DirectionalLight | null>(null);
  const sunTargetRef = useRef<THREE.Object3D | null>(null);
  const hemiLightRef = useRef<THREE.HemisphereLight | null>(null);
  const facadeFillRef = useRef<THREE.DirectionalLight | null>(null);
  const warmLightRefs = useRef<(THREE.PointLight | null)[]>([]);
  const lightLerpRef = useRef({
    zenith: new THREE.Color(LIGHTING_PRESETS.sunset.zenith),
    horizon: new THREE.Color(LIGHTING_PRESETS.sunset.horizon),
    sunColor: new THREE.Color(LIGHTING_PRESETS.sunset.sunColor),
    sunDir: new THREE.Vector3(...LIGHTING_PRESETS.sunset.sunDir).normalize(),
    sunStrength: LIGHTING_PRESETS.sunset.sunStrength,
    sunLightIntensity: LIGHTING_PRESETS.sunset.sunLightIntensity,
    hemiSky: new THREE.Color(LIGHTING_PRESETS.sunset.hemiSkyColor),
    hemiGround: new THREE.Color(LIGHTING_PRESETS.sunset.hemiGroundColor),
    hemiIntensity: LIGHTING_PRESETS.sunset.hemiIntensity,
    facadeColor: new THREE.Color(LIGHTING_PRESETS.sunset.facadeFillColor),
    facadeIntensity: LIGHTING_PRESETS.sunset.facadeFillIntensity,
    exposure: LIGHTING_PRESETS.sunset.exposure,
    envIntensity: LIGHTING_PRESETS.sunset.envIntensity,
    warmMultiplier: LIGHTING_PRESETS.sunset.warmMultiplier,
    targetColor: new THREE.Color(),
    shadowDirtyAccum: 0,
  });

  const simRef = useRef<{
    ready: boolean;
    nav: NavigationEngine | null;
    batched: BatchedSceneResult | null;
    walking: WalkingState | null;
    transition: TransitionState | null;
    restore: THREE.Vector3 | null;
    selectedSeat: Seat | null;
    tourRun: number;
    yaw: number;
    pitch: number;
    targetYaw: number;
    targetPitch: number;
    moveVel: THREE.Vector3;
    doorOpen: number;
    elapsed: number;
    keys: Set<string>;
    pointer: { x: number; y: number; lx: number; ly: number; id: number } | null;
    drag: boolean;
    fpsSamples: number;
    fpsAccum: number;
    lastPublishedFps: number;
    lowFpsStreak: number;
    lastHoverId: number | null;
  }>({
    ready: false,
    nav: null,
    batched: null,
    walking: null,
    transition: null,
    restore: null,
    selectedSeat: null,
    tourRun: 0,
    yaw: 0,
    pitch: 0,
    targetYaw: 0,
    targetPitch: 0,
    moveVel: new THREE.Vector3(),
    doorOpen: 0,
    elapsed: 0,
    keys: new Set(),
    pointer: null,
    drag: false,
    fpsSamples: 0,
    fpsAccum: 0,
    lastPublishedFps: -1,
    lowFpsStreak: 0,
    lastHoverId: null,
  });

  const scratchRef = useRef<{
    raycaster: THREE.Raycaster;
    floorPlane: THREE.Plane;
    pointerNdc: THREE.Vector2;
    tempVec: THREE.Vector3;
    tempDir: THREE.Vector3;
    tempForward: THREE.Vector3;
    tempRight: THREE.Vector3;
    tempMove: THREE.Vector3;
    tempLook: THREE.Vector3;
    tempEuler: THREE.Euler;
  } | null>(null);

  if (scratchRef.current === null) {
    scratchRef.current = {
      raycaster: new THREE.Raycaster(),
      floorPlane: new THREE.Plane(new THREE.Vector3(0, 1, 0), -0.03),
      pointerNdc: new THREE.Vector2(),
      tempVec: new THREE.Vector3(),
      tempDir: new THREE.Vector3(),
      tempForward: new THREE.Vector3(),
      tempRight: new THREE.Vector3(),
      tempMove: new THREE.Vector3(),
      tempLook: new THREE.Vector3(),
      tempEuler: new THREE.Euler(0, 0, 0, 'YXZ'),
    };
  }

  const syncAnglesFromCamera = useCallback(() => {
    const { camera } = getThree();
    const scratch = scratchRef.current;
    if (!scratch) return;
    scratch.tempEuler.setFromQuaternion(camera.quaternion, 'YXZ');
    simRef.current.yaw = scratch.tempEuler.y;
    simRef.current.pitch = scratch.tempEuler.x;
    simRef.current.targetYaw = scratch.tempEuler.y;
    simRef.current.targetPitch = scratch.tempEuler.x;
  }, [getThree]);

  const updateZoneFromCamera = useCallback(() => {
    const { camera } = getThree();
    const z = getZoneFromPosition(camera.position.x, camera.position.z);
    if (useExperienceStore.getState().activeZone !== z) {
      useExperienceStore.getState().setActiveZone(z);
    }
  }, [getThree]);

  const cancelMovement = useCallback(() => {
    const sim = simRef.current;
    sim.moveVel.set(0, 0, 0);
    if (sim.walking) {
      const w = sim.walking;
      sim.walking = null;
      w.resolve(false);
    }
    if (sim.transition) {
      const t = sim.transition;
      sim.transition = null;
      t.resolve(false);
    }
    sim.tourRun += 1;
    const store = useExperienceStore.getState();
    if (store.touring) {
      store.setTouring(false);
    }
    if (sim.restore) {
      store.setMode('seated');
      store.setInstruction('Seated view · Drag to look around');
    } else if (store.heroVisible) {
      store.setMode('arrival');
    } else {
      store.setMode('exploring');
      store.setInstruction('Drag to look · Click floor or table');
    }
  }, []);

  const glideTo = useCallback(
    (position: THREE.Vector3, lookTarget: THREE.Vector3, ms = 800): Promise<boolean> => {
      const { camera } = getThree();
      const sim = simRef.current;
      if (sim.transition) {
        const prev = sim.transition;
        sim.transition = null;
        prev.resolve(false);
      }
      const duration = prefersReducedMotion() ? Math.min(ms, 80) : ms;
      useExperienceStore.getState().setMode('transitioning');
      return new Promise((resolve) => {
        sim.transition = {
          p0: camera.position.clone(),
          p1: position.clone(),
          q0: camera.quaternion.clone(),
          q1: lookAtQuat(position, lookTarget),
          elapsed: 0,
          ms: Math.max(16, duration),
          resolve,
        };
      });
    },
    [getThree],
  );

  const walkTo = useCallback(
    (targetXZ: [number, number]): Promise<boolean> => {
      const { camera } = getThree();
      const sim = simRef.current;
      if (!sim.nav) return Promise.resolve(false);

      const path = sim.nav.path([camera.position.x, camera.position.z], targetXZ);
      if (!path) {
        useExperienceStore.getState().notify('No walking route to that point.');
        return Promise.resolve(false);
      }

      if (sim.walking) {
        const prev = sim.walking;
        sim.walking = null;
        prev.resolve(false);
      }

      const points = path.map(([x, z]) => new THREE.Vector3(x, EYE_HEIGHT, z));
      if (points.length && camera.position.distanceTo(points[0]) < 0.08) {
        points.shift();
      }

      const store = useExperienceStore.getState();
      store.setHeroVisible(false);
      store.setMode('walking');
      store.setInstruction('Walking · Click another location to change direction');

      return new Promise((resolve) => {
        sim.walking = { points, resolve };
      });
    },
    [getThree],
  );

  const leaveSeat = useCallback(async (): Promise<boolean> => {
    const sim = simRef.current;
    const store = useExperienceStore.getState();
    if (!sim.restore) {
      sim.selectedSeat = null;
      store.setSeatedState(false, null);
      return true;
    }

    const restorePos = sim.restore.clone();
    sim.restore = null;
    sim.selectedSeat = null;
    store.setSeatedState(false, null);
    store.setBarState(null, null);

    const lookForward = restorePos.clone().add(new THREE.Vector3(0, 0, -1));
    const ok = await glideTo(restorePos, lookForward, 650);
    if (ok) {
      store.setMode('exploring');
      store.setInstruction('Drag to look · Click floor or table');
      updateZoneFromCamera();
    }
    return ok;
  }, [glideTo, updateZoneFromCamera]);

  const goToZone = useCallback(
    async (zoneName: DiningZone): Promise<void> => {
      const sim = simRef.current;
      if (!sim.ready) return;

      cancelMovement();
      const store = useExperienceStore.getState();
      if (sim.restore && !(await leaveSeat())) return;

      store.setSeatedState(false, null);
      store.setBarState(null, null);
      store.setMapOpen(false);
      store.setHelpOpen(false);
      store.setHeroVisible(false);

      if (!(await walkTo(ZONE_ANCHORS[zoneName]))) return;

      if (zoneName === 'arrival') {
        const originVec = new THREE.Vector3(...ORIGIN_POSITION);
        const targetVec = new THREE.Vector3(...INTRO_TARGET);
        const ok = await glideTo(originVec, targetVec, 700);
        if (!ok) return;
        store.setHeroVisible(true);
        store.setMode('arrival');
      } else {
        if (zoneName === 'bar') {
          const cam = getThree().camera;
          await glideTo(cam.position.clone(), new THREE.Vector3(-7.5, 1.75, 5.8), 650);
        }
        store.setMode('exploring');
        store.setInstruction(
          zoneName === 'bar'
            ? 'Drag to look · Click a bar stool or wine bottle'
            : 'Drag to look · Click floor or table',
        );
      }
      store.setActiveZone(zoneName);
    },
    [cancelMovement, getThree, glideTo, leaveSeat, walkTo],
  );

  const sitAtBar = useCallback(
    async (stool: BarStoolSpec): Promise<void> => {
      const { camera } = getThree();
      const sim = simRef.current;
      if (!sim.ready || !sim.nav) return;

      cancelMovement();
      const store = useExperienceStore.getState();
      store.setMapOpen(false);
      store.setHelpOpen(false);
      store.setHeroVisible(false);
      if (sim.restore && !(await leaveSeat())) return;

      store.setInstruction(`Walking to ${stool.label}…`);
      if (!(await walkTo(stool.approachXZ))) return;

      sim.restore = new THREE.Vector3(camera.position.x, EYE_HEIGHT, camera.position.z);
      const seatPos = new THREE.Vector3(...stool.seatPos);
      const seatLook = new THREE.Vector3(...stool.lookAt);
      if (!(await glideTo(seatPos, seatLook, 750))) return;

      store.setBarState(stool, null);
      store.setMode('seated');
      store.setInstruction(`${stool.label} · Click any bottle to inspect`);
      updateZoneFromCamera();
    },
    [cancelMovement, getThree, glideTo, leaveSeat, updateZoneFromCamera, walkTo],
  );

  const inspectBottle = useCallback(
    async (bottle: WineBottleSpec): Promise<void> => {
      const { camera } = getThree();
      const sim = simRef.current;
      if (!sim.ready || !sim.nav) return;

      cancelMovement();
      const store = useExperienceStore.getState();
      store.setMapOpen(false);
      store.setHelpOpen(false);
      store.setHeroVisible(false);

      if (!sim.restore) {
        if (!(await walkTo([bottle.position[0], 3.25]))) return;
        sim.restore = new THREE.Vector3(camera.position.x, EYE_HEIGHT, camera.position.z);
      }

      const inspectPos = new THREE.Vector3(...bottle.inspectPos);
      const lookPos = new THREE.Vector3(...bottle.lookAt);
      if (!(await glideTo(inspectPos, lookPos, 700))) return;

      store.setBarState(null, bottle);
      store.setMode('seated');
      store.setInstruction(`${bottle.name} · Drag to look`);
      updateZoneFromCamera();
    },
    [cancelMovement, getThree, glideTo, updateZoneFromCamera, walkTo],
  );

  const chooseSeat = useCallback(
    async (seat: Seat): Promise<void> => {
      const { camera } = getThree();
      const sim = simRef.current;
      if (!sim.ready || !sim.nav) return;

      cancelMovement();
      const store = useExperienceStore.getState();
      store.setMapOpen(false);
      store.setHelpOpen(false);
      store.setHeroVisible(false);

      if (sim.restore && !(await leaveSeat())) return;

      const approachXZ = sim.nav.approach(seat);
      store.setInstruction(
        `Walking to Table ${String(seat.tableId).padStart(2, '0')}…`,
      );
      if (!(await walkTo(approachXZ))) return;

      sim.restore = new THREE.Vector3(camera.position.x, EYE_HEIGHT, camera.position.z);
      sim.selectedSeat = seat;

      const seatPos = new THREE.Vector3(...fromZUpTuple(seat.position));
      const seatLook = new THREE.Vector3(...fromZUpTuple(seat.lookAt));
      if (!(await glideTo(seatPos, seatLook, 800))) return;
      if (sim.selectedSeat?.seatId !== seat.seatId) return;

      store.setSeatedState(true, seat);
      store.setMode('seated');
      store.setInstruction('Seated view · Drag to look around');
      updateZoneFromCamera();
    },
    [cancelMovement, getThree, glideTo, leaveSeat, updateZoneFromCamera, walkTo],
  );

  const standUp = useCallback(async (): Promise<void> => {
    cancelMovement();
    await leaveSeat();
  }, [cancelMovement, leaveSeat]);

  const startTour = useCallback(async (): Promise<void> => {
    const { camera } = getThree();
    const sim = simRef.current;
    if (!sim.ready) return;

    cancelMovement();
    if (sim.restore && !(await leaveSeat())) return;

    const runId = ++sim.tourRun;
    const store = useExperienceStore.getState();
    store.setMapOpen(false);
    store.setHelpOpen(false);
    store.setHeroVisible(false);
    store.setTouring(true);
    store.setMode('touring');

    const routeZones: DiningZone[] = ['hall', 'bar', 'terrace', 'sunset'];
    for (const z of routeZones) {
      if (sim.tourRun !== runId) return;
      if (!(await walkTo(ZONE_ANCHORS[z]))) return;
      if (sim.tourRun !== runId) return;

      store.setActiveZone(z);
      store.setMode('touring');

      const camPos = camera.position.clone();
      const focusTarget =
        z === 'bar'
          ? new THREE.Vector3(-7.5, 2, 5.3)
          : z === 'sunset'
            ? new THREE.Vector3(-9, 1.6, -29)
            : new THREE.Vector3(0, 1.6, -20);

      if (!(await glideTo(camPos, focusTarget, 950))) return;
      if (sim.tourRun !== runId) return;

      const pauseMs = prefersReducedMotion() ? 200 : 650;
      await new Promise<void>((resolve) => {
        const timer = window.setTimeout(resolve, pauseMs);
        const check = () => {
          if (sim.tourRun !== runId) {
            window.clearTimeout(timer);
            resolve();
          }
        };
        window.setTimeout(check, 60);
      });
    }

    if (sim.tourRun === runId) {
      store.setTouring(false);
      store.setMode('exploring');
      store.setInstruction('Drag to look · Click floor or table');
      store.notify('Tour complete. Pick any table to preview its view.');
    }
  }, [cancelMovement, getThree, glideTo, leaveSeat, walkTo]);

  const stopTour = useCallback(() => {
    cancelMovement();
  }, [cancelMovement]);

  const setMoveKey = useCallback(
    (key: 'w' | 'a' | 's' | 'd', active: boolean) => {
      const sim = simRef.current;
      if (active) {
        if (!sim.keys.has(key)) cancelMovement();
        sim.keys.add(key);
      } else {
        sim.keys.delete(key);
      }
    },
    [cancelMovement],
  );

  // Initialize camera origin once on mount
  useEffect(() => {
    const { camera } = getThree();
    camera.position.set(...ORIGIN_POSITION);
    camera.lookAt(...INTRO_TARGET);
    syncAnglesFromCamera();
  }, [getThree, syncAnglesFromCamera]);

  // Register controller bridge for UI components
  useEffect(() => {
    const store = useExperienceStore.getState();
    store.setController({
      goToZone,
      startTour,
      stopTour,
      chooseSeat,
      sitAtBar,
      inspectBottle,
      standUp,
      cancelMovement,
      setMoveKey,
    });
    return () => {
      useExperienceStore.getState().setController(null);
    };
  }, [cancelMovement, chooseSeat, goToZone, inspectBottle, setMoveKey, sitAtBar, standUp, startTour, stopTour]);

  // Wire directional light target cleanly
  useEffect(() => {
    if (sunLightRef.current && sunTargetRef.current) {
      sunLightRef.current.target = sunTargetRef.current;
    }
  }, []);

  // Load GLB + seat coordinates once and dispose cleanly on unmount
  useEffect(() => {
    let cancelled = false;
    const startedAt = performance.now();
    const { gl } = getThree();
    const sim = simRef.current;
    const store = useExperienceStore.getState();
    const loader = new GLTFLoader();
    const dracoLoader = new DRACOLoader();
    dracoLoader.setDecoderPath('/draco/');
    loader.setDRACOLoader(dracoLoader);

    async function initScene() {
      try {
        store.setLoadingState(4, 'Preparing your arrival…');

        const loadAndBuild = async () => {
          const [gltf, seatsPayload] = await Promise.all([
            loader.loadAsync('/the_asthetics.glb', (progress) => {
              if (cancelled) return;
              if (progress.total > 0) {
                const pct = Math.min(76, Math.max(4, Math.round((progress.loaded / progress.total) * 72) + 4));
                store.setLoadingState(pct, 'Downloading coastal pavilion…');
              } else {
                const expectedBytes = 7_352_620;
                const pct = Math.min(76, Math.max(6, Math.round((progress.loaded / expectedBytes) * 70) + 6));
                const mb = (progress.loaded / (1024 * 1024)).toFixed(1);
                store.setLoadingState(pct, `Downloading pavilion · ${mb} MB`);
              }
            }),
            fetch('/seat_coordinates.json').then(async (res) => {
              if (!res.ok) throw new Error('Missing seat coordinates');
              return (await res.json()) as SeatCoordinatesPayload;
            }),
          ]);

          // Release Draco WASM workers immediately after decode
          dracoLoader.dispose();

          if (cancelled) {
            gltf.scene.traverse((obj) => {
              if (obj instanceof THREE.Mesh) {
                obj.geometry.dispose();
                const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
                mats.forEach((m) => m.dispose());
              }
            });
            gltf.scene.clear();
            return null;
          }

          store.setLoadingState(80, 'Batching pavilion geometry…');
          await yieldToMain();
          if (cancelled) return null;

          const built = buildBatchedRestaurantScene(gltf.scene, seatsPayload.seats, {
            disableTransmission: isMobile || store.quality !== 'high',
          });
          gltf.scene.traverse((obj) => {
            if (obj instanceof THREE.Mesh) {
              obj.geometry.dispose();
              const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
              for (const m of mats) {
                if (m && !built.materials.has(m)) {
                  m.dispose();
                }
              }
            }
          });
          gltf.scene.clear();
          return { built, seats: seatsPayload.seats };
        };

        const yieldToMain = () =>
          new Promise<void>((resolve) => {
            window.setTimeout(resolve, 0);
          });

        const payload = await loadAndBuild();
        if (!payload || cancelled) return;
        const { built, seats } = payload;

        store.setLoadingState(88, 'Mapping terrace & dining routes…');
        await yieldToMain();
        if (cancelled) return;

        // Progressive GPU reveal: keep arrival/architecture visible immediately and stagger interior meshes
        // across frames to prevent multi-second shader-compilation freezes on the main thread.
        const deferredMeshes: THREE.Object3D[] = [];
        for (const child of built.group.children) {
          const isArrivalOrArch =
            !child.name ||
            /^(Batch_|Inst_)?(Arrival|Architecture|Context|Site|Beach|Courtyard|Landscape|Door_|Pool_|Site_Ocean|V3_)/i.test(child.name);
          if (!isArrivalOrArch) {
            child.visible = false;
            deferredMeshes.push(child);
          }
        }

        sim.nav = makeNavigation(seats);
        sim.batched = built;
        sim.ready = true;
        setBatchedGroup(built.group);

        gl.shadowMap.autoUpdate = false;
        gl.shadowMap.needsUpdate = true;

        store.setLoadingState(95, 'Rendering arrival pavilion…');
        await new Promise<void>((resolve) => {
          window.requestAnimationFrame(() => resolve());
        });
        if (cancelled) return;

        const durationMs = Math.round(performance.now() - startedAt);
        store.setReady(seats, durationMs);

        // Progressively reveal remaining meshes in small batches so shaders compile smoothly across frames
        if (deferredMeshes.length > 0) {
          const BATCH_SIZE = 18;
          let idx = 0;
          const revealNextBatch = () => {
            if (cancelled) return;
            const end = Math.min(idx + BATCH_SIZE, deferredMeshes.length);
            for (let i = idx; i < end; i++) {
              deferredMeshes[i].visible = true;
            }
            idx = end;
            if (idx < deferredMeshes.length) {
              window.setTimeout(revealNextBatch, 24);
            } else {
              gl.shadowMap.needsUpdate = true;
            }
          };
          window.setTimeout(revealNextBatch, 32);
        }
      } catch (err) {
        if (cancelled) return;
        const message = err instanceof Error ? err.message : 'Unable to load 3D restaurant';
        store.setLoadError(message);
      }
    }

    void initScene();

    return () => {
      cancelled = true;
      sim.ready = false;
      cancelMovement();
      dracoLoader.dispose();
      if (sim.batched) {
        disposeBatchedRestaurantScene(sim.batched);
        sim.batched = null;
      }
      setBatchedGroup(null);
    };
  }, [cancelMovement, getThree, isMobile]);

  // Initialize tone mapping and shadow map configuration
  useEffect(() => {
    const { gl } = getThree();
    gl.toneMapping = THREE.ACESFilmicToneMapping;
    gl.shadowMap.enabled = true;
    gl.shadowMap.type = THREE.PCFSoftShadowMap;
    gl.shadowMap.autoUpdate = false;
    gl.shadowMap.needsUpdate = true;
  }, [quality, getThree, batchedGroup]);

  // Pointer & keyboard input listeners (single registration, clean disposal)
  useEffect(() => {
    const { gl, camera } = getThree();
    const canvas = gl.domElement;

    const pickTargetAtClient = (clientX: number, clientY: number): PickProxyUserData | null => {
      const sim = simRef.current;
      const scratch = scratchRef.current;
      if (!sim.batched || !scratch) return null;
      const rect = canvas.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return null;

      scratch.pointerNdc.set(
        ((clientX - rect.left) / rect.width) * 2 - 1,
        1 - ((clientY - rect.top) / rect.height) * 2,
      );
      scratch.raycaster.setFromCamera(scratch.pointerNdc, camera);

      const hits = scratch.raycaster.intersectObjects(sim.batched.pickables, false);
      if (!hits.length || hits[0].distance > 24) return null;

      const hit = hits[0];
      const block = scratch.raycaster.intersectObjects(sim.batched.occluders, false)[0];
      if (block && block.distance + 0.24 < hit.distance) return null;

      return hit.object.userData as PickProxyUserData;
    };

    const pickSeatAtClient = (clientX: number, clientY: number): Seat | null => {
      const data = pickTargetAtClient(clientX, clientY);
      if (!data) return null;
      if (data.seat) return data.seat;
      if (data.tableId !== undefined) {
        return useExperienceStore.getState().tables.get(data.tableId)?.[0] ?? null;
      }
      return null;
    };

    const onPointerDown = (e: PointerEvent) => {
      const sim = simRef.current;
      if (!sim.ready || sim.transition || e.button !== 0) return;
      sim.pointer = {
        x: e.clientX,
        y: e.clientY,
        lx: e.clientX,
        ly: e.clientY,
        id: e.pointerId,
      };
      sim.drag = false;
      try {
        canvas.setPointerCapture(e.pointerId);
      } catch {
        // Ignore synthetic pointer events without active capture
      }
    };

    const onPointerMove = (e: PointerEvent) => {
      const sim = simRef.current;
      const scratch = scratchRef.current;
      if (!sim.ready || !scratch) return;

      if (sim.pointer) {
        if (Math.hypot(e.clientX - sim.pointer.x, e.clientY - sim.pointer.y) > 4) {
          sim.drag = true;
        }
        if (sim.drag) {
          if (sim.walking) cancelMovement();
          const maxPitch = sim.restore ? 0.55 : 0.85;
          sim.targetYaw -= (e.clientX - sim.pointer.lx) * 0.0036;
          sim.targetPitch = THREE.MathUtils.clamp(
            sim.targetPitch - (e.clientY - sim.pointer.ly) * 0.0036,
            -maxPitch,
            maxPitch,
          );
          canvas.style.cursor = 'grabbing';
        }
        sim.pointer.lx = e.clientX;
        sim.pointer.ly = e.clientY;
        return;
      }

      if (e.pointerType === 'mouse' && !sim.transition) {
        const hitTarget = pickTargetAtClient(e.clientX, e.clientY);
        const hitSeat = pickSeatAtClient(e.clientX, e.clientY);
        const hoverId = hitSeat ? hitSeat.tableId : null;
        if (hoverId !== sim.lastHoverId) {
          sim.lastHoverId = hoverId;
          useExperienceStore.getState().setHoveredTableId(hoverId);
        }
        const isInteractive = Boolean(hoverId || hitTarget?.barStoolId || hitTarget?.bottleId);
        canvas.style.cursor = isInteractive ? 'pointer' : 'grab';
      }
    };

    const onPointerCancel = () => {
      simRef.current.pointer = null;
      canvas.style.cursor = 'grab';
    };

    const onPointerUp = (e: PointerEvent) => {
      const sim = simRef.current;
      const scratch = scratchRef.current;
      if (sim.pointer && !sim.drag && scratch) {
        const hitTarget = pickTargetAtClient(e.clientX, e.clientY);
        const hitSeat = pickSeatAtClient(e.clientX, e.clientY);
        if (hitSeat) {
          void chooseSeat(hitSeat);
        } else if (hitTarget?.bottleId) {
          const bottle = WINE_BOTTLES.find((b) => b.id === hitTarget.bottleId);
          if (bottle) void inspectBottle(bottle);
        } else if (hitTarget?.barStoolId) {
          const stool = BAR_STOOLS.find((s) => s.id === hitTarget.barStoolId);
          if (stool) void sitAtBar(stool);
        } else if (!sim.restore && sim.nav) {
          const rect = canvas.getBoundingClientRect();
          scratch.pointerNdc.set(
            ((e.clientX - rect.left) / rect.width) * 2 - 1,
            1 - ((e.clientY - rect.top) / rect.height) * 2,
          );
          scratch.raycaster.setFromCamera(scratch.pointerNdc, camera);
          if (
            scratch.raycaster.ray.intersectPlane(scratch.floorPlane, scratch.tempVec) &&
            scratch.tempVec.distanceTo(camera.position) < 45 &&
            sim.nav.free(scratch.tempVec.x, scratch.tempVec.z)
          ) {
            cancelMovement();
            void walkTo([scratch.tempVec.x, scratch.tempVec.z]);
          } else {
            useExperienceStore
              .getState()
              .notify('Choose a clear walking area or select a table.');
          }
        }
      }
      sim.pointer = null;
      canvas.style.cursor = 'grab';
    };

    const onPointerLeave = () => {
      if (simRef.current.lastHoverId !== null) {
        simRef.current.lastHoverId = null;
        useExperienceStore.getState().setHoveredTableId(null);
      }
    };

    const onKeyDown = (e: KeyboardEvent) => {
      if (!e || typeof e.key !== 'string') return;

      const store = useExperienceStore.getState();
      if (isEscapeKey(e)) {
        cancelMovement();
        store.setMapOpen(false);
        store.setHelpOpen(false);
        if (simRef.current.restore) {
          void leaveSeat();
        }
        return;
      }

      const activeTag = document.activeElement?.tagName;
      if (activeTag && ['INPUT', 'SELECT', 'TEXTAREA'].includes(activeTag)) {
        return;
      }

      const mapped = mapKeyCode(e.key);
      if (mapped) {
        e.preventDefault();
        if (!simRef.current.keys.has(mapped)) {
          cancelMovement();
        }
        simRef.current.keys.add(mapped);
      }
    };

    const onKeyUp = (e: KeyboardEvent) => {
      const mapped = mapKeyCode(e?.key);
      if (mapped) {
        simRef.current.keys.delete(mapped);
      }
    };

    const resetMovementKeys = () => {
      simRef.current.keys.clear();
      simRef.current.moveVel.set(0, 0, 0);
    };

    const onVisibilityChange = () => {
      if (document.hidden) {
        resetMovementKeys();
      }
    };

    canvas.addEventListener('pointerdown', onPointerDown);
    canvas.addEventListener('pointermove', onPointerMove);
    canvas.addEventListener('pointercancel', onPointerCancel);
    canvas.addEventListener('pointerup', onPointerUp);
    canvas.addEventListener('pointerleave', onPointerLeave);
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', resetMovementKeys);
    document.addEventListener('visibilitychange', onVisibilityChange);

    return () => {
      canvas.removeEventListener('pointerdown', onPointerDown);
      canvas.removeEventListener('pointermove', onPointerMove);
      canvas.removeEventListener('pointercancel', onPointerCancel);
      canvas.removeEventListener('pointerup', onPointerUp);
      canvas.removeEventListener('pointerleave', onPointerLeave);
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', resetMovementKeys);
      document.removeEventListener('visibilitychange', onVisibilityChange);
    };
  }, [cancelMovement, chooseSeat, getThree, inspectBottle, leaveSeat, sitAtBar, walkTo]);

  // Single R3F frame loop: transitions, walking, WASD movement, sliding doors, water drift, FPS
  useFrame((state, rawDelta) => {
    const sim = simRef.current;
    const scratch = scratchRef.current;
    if (!scratch) return;

    const cam = state.camera;
    const dt = Math.min(rawDelta, 0.12);
    sim.elapsed += dt;

    sim.fpsSamples += 1;
    sim.fpsAccum += rawDelta;
    if (sim.fpsAccum >= 1) {
      const fps = Math.round((sim.fpsSamples / sim.fpsAccum) * 10) / 10;
      if (Math.abs(fps - sim.lastPublishedFps) >= 1) {
        sim.lastPublishedFps = fps;
        useExperienceStore.getState().setMeasuredFps(fps);
      }
      if (sim.ready && sim.elapsed > 3) {
        if (quality === 'high' && !adaptiveEffectsOff && fps < 26) {
          sim.lowFpsStreak += 1;
          if (sim.lowFpsStreak >= 3) {
            setAdaptiveEffectsOff(true);
            useExperienceStore.getState().setQuality('low');
            sim.lowFpsStreak = 0;
          }
        } else if ((quality === 'low' || adaptiveEffectsOff) && fps < 8) {
          sim.lowFpsStreak += 1;
          if (sim.lowFpsStreak >= 5 && !useExperienceStore.getState().lowPerformanceFallback) {
            useExperienceStore.getState().setLowPerformanceFallback(true);
          }
        } else {
          sim.lowFpsStreak = 0;
        }
      }
      if (typeof window !== 'undefined') {
        (window as unknown as Record<string, unknown>).__ASTHETICS_RENDER_INFO__ = {
          fps,
          calls: state.gl.info.render.calls,
          triangles: state.gl.info.render.triangles,
          geometries: state.gl.info.memory.geometries,
          textures: state.gl.info.memory.textures,
          programs: state.gl.info.programs?.length ?? 0,
        };
      }
      sim.fpsSamples = 0;
      sim.fpsAccum = 0;
    }

    if (sim.transition) {
      const tr = sim.transition;
      tr.elapsed += dt * 1000;
      const u = Math.min(1, tr.elapsed / tr.ms);
      const ease = u < 0.5 ? 4 * u * u * u : 1 - Math.pow(-2 * u + 2, 3) / 2;
      cam.position.lerpVectors(tr.p0, tr.p1, ease);
      cam.quaternion.slerpQuaternions(tr.q0, tr.q1, ease);
      if (u === 1) {
        sim.transition = null;
        syncAnglesFromCamera();
        tr.resolve(true);
      }
    } else if (sim.walking) {
      const wk = sim.walking;
      if (!wk.points.length) {
        sim.walking = null;
        syncAnglesFromCamera();
        updateZoneFromCamera();
        const store = useExperienceStore.getState();
        if (!store.touring) {
          store.setMode('exploring');
          store.setInstruction('Drag to look · Click floor or table');
        }
        wk.resolve(true);
      } else {
        const targetPt = wk.points[0];
        scratch.tempDir.copy(targetPt).sub(cam.position);
        const dist = scratch.tempDir.length();
        if (dist < 0.04) {
          cam.position.copy(targetPt);
          wk.points.shift();
        } else {
          scratch.tempVec.set(scratch.tempDir.x, 0, scratch.tempDir.z);
          if (scratch.tempVec.lengthSq() > 0.015) {
            scratch.tempLook.copy(cam.position).add(scratch.tempVec.normalize());
            cam.quaternion.slerp(
              lookAtQuat(cam.position, scratch.tempLook),
              1 - Math.exp(-dt * 5.8),
            );
            syncAnglesFromCamera();
          }
          const finalLeg = wk.points.length === 1;
          const speed = finalLeg ? THREE.MathUtils.clamp(dist * 3.0, 1.8, 4.4) : 4.4;
          cam.position.addScaledVector(scratch.tempDir, Math.min(1, (dt * speed) / dist));
          updateZoneFromCamera();
        }
      }
    } else {
      // Smooth damped pointer look inertia during manual exploration/seated look
      if (
        Math.abs(sim.targetYaw - sim.yaw) > 1e-5 ||
        Math.abs(sim.targetPitch - sim.pitch) > 1e-5
      ) {
        const lookAlpha = 1 - Math.exp(-dt * 18);
        sim.yaw = THREE.MathUtils.lerp(sim.yaw, sim.targetYaw, lookAlpha);
        sim.pitch = THREE.MathUtils.lerp(sim.pitch, sim.targetPitch, lookAlpha);
        cam.quaternion.setFromEuler(
          scratch.tempEuler.set(sim.pitch, sim.yaw, 0, 'YXZ'),
        );
      }

      if (sim.nav && !sim.restore) {
        scratch.tempMove.set(0, 0, 0);
        if (sim.keys.size) {
          scratch.tempForward.set(0, 0, -1).applyQuaternion(cam.quaternion);
          scratch.tempForward.y = 0;
          scratch.tempForward.normalize();

          scratch.tempRight.set(1, 0, 0).applyQuaternion(cam.quaternion);
          scratch.tempRight.y = 0;
          scratch.tempRight.normalize();

          if (sim.keys.has('w')) scratch.tempMove.add(scratch.tempForward);
          if (sim.keys.has('s')) scratch.tempMove.sub(scratch.tempForward);
          if (sim.keys.has('d')) scratch.tempMove.add(scratch.tempRight);
          if (sim.keys.has('a')) scratch.tempMove.sub(scratch.tempRight);

          if (scratch.tempMove.lengthSq() > 0) {
            scratch.tempMove.normalize().multiplyScalar(2.85);
          }
        }

        // Exponential acceleration/deceleration damping for natural architectural camera feel
        const velBlend = 1 - Math.exp(-dt * (scratch.tempMove.lengthSq() > 0 ? 8.5 : 10.5));
        sim.moveVel.lerp(scratch.tempMove, velBlend);

        if (sim.moveVel.lengthSq() > 0.0004) {
          const dx = sim.moveVel.x * dt;
          const dz = sim.moveVel.z * dt;
          if (sim.nav.free(cam.position.x + dx, cam.position.z)) {
            cam.position.x += dx;
          } else {
            sim.moveVel.x = 0;
          }
          if (sim.nav.free(cam.position.x, cam.position.z + dz)) {
            cam.position.z += dz;
          } else {
            sim.moveVel.z = 0;
          }
          cam.position.y = THREE.MathUtils.lerp(cam.position.y, EYE_HEIGHT, 0.14);
          const store = useExperienceStore.getState();
          if (store.heroVisible) store.setHeroVisible(false);
          if (store.mode !== 'exploring') {
            store.setMode('exploring');
            store.setInstruction('Drag to look · Click floor or table');
          }
          updateZoneFromCamera();
        }
      }
    }

    // Smooth cinematic lighting & atmosphere crossfade
    const targetPreset = LIGHTING_PRESETS[useExperienceStore.getState().lighting];
    const ll = lightLerpRef.current;
    const lightAlpha = prefersReducedMotion() ? 1 : 1 - Math.exp(-dt * 3.6);

    ll.zenith.lerp(ll.targetColor.set(targetPreset.zenith), lightAlpha);
    ll.horizon.lerp(ll.targetColor.set(targetPreset.horizon), lightAlpha);
    ll.sunColor.lerp(ll.targetColor.set(targetPreset.sunColor), lightAlpha);
    ll.hemiSky.lerp(ll.targetColor.set(targetPreset.hemiSkyColor), lightAlpha);
    ll.hemiGround.lerp(ll.targetColor.set(targetPreset.hemiGroundColor), lightAlpha);
    ll.facadeColor.lerp(ll.targetColor.set(targetPreset.facadeFillColor), lightAlpha);

    scratch.tempVec.set(...targetPreset.sunDir).normalize();
    const sunMoved = ll.sunDir.distanceToSquared(scratch.tempVec) > 1e-4;
    ll.sunDir.lerp(scratch.tempVec, lightAlpha).normalize();

    ll.sunStrength = THREE.MathUtils.lerp(ll.sunStrength, targetPreset.sunStrength, lightAlpha);
    ll.sunLightIntensity = THREE.MathUtils.lerp(ll.sunLightIntensity, targetPreset.sunLightIntensity, lightAlpha);
    ll.hemiIntensity = THREE.MathUtils.lerp(ll.hemiIntensity, targetPreset.hemiIntensity, lightAlpha);
    ll.facadeIntensity = THREE.MathUtils.lerp(ll.facadeIntensity, targetPreset.facadeFillIntensity, lightAlpha);
    ll.exposure = THREE.MathUtils.lerp(ll.exposure, targetPreset.exposure, lightAlpha);
    ll.envIntensity = THREE.MathUtils.lerp(ll.envIntensity, targetPreset.envIntensity, lightAlpha);
    ll.warmMultiplier = THREE.MathUtils.lerp(ll.warmMultiplier, targetPreset.warmMultiplier, lightAlpha);

    state.gl.toneMappingExposure = ll.exposure;
    state.scene.environmentIntensity = ll.envIntensity;

    if (hemiLightRef.current) {
      hemiLightRef.current.color.copy(ll.hemiSky);
      hemiLightRef.current.groundColor.copy(ll.hemiGround);
      hemiLightRef.current.intensity = ll.hemiIntensity;
    }
    if (sunLightRef.current) {
      sunLightRef.current.color.copy(ll.sunColor);
      sunLightRef.current.intensity = ll.sunLightIntensity;
      sunLightRef.current.position.copy(ll.sunDir).multiplyScalar(48);
      if (sunMoved && quality === 'high') {
        ll.shadowDirtyAccum += dt;
        if (ll.shadowDirtyAccum > 0.08) {
          state.gl.shadowMap.needsUpdate = true;
          ll.shadowDirtyAccum = 0;
        }
      }
    }
    if (facadeFillRef.current) {
      facadeFillRef.current.color.copy(ll.facadeColor);
      facadeFillRef.current.intensity = ll.facadeIntensity;
    }
    for (let i = 0; i < WARM_PRACTICAL_LIGHTS.length; i++) {
      const pl = warmLightRefs.current[i];
      if (pl) {
        pl.intensity = WARM_PRACTICAL_LIGHTS[i].power * ll.warmMultiplier;
      }
    }

    if (sim.batched) {
      const doorTarget = shouldDoorsOpen(cam.position.x, cam.position.z) ? 1 : 0;
      const nextDoor = THREE.MathUtils.lerp(sim.doorOpen, doorTarget, 1 - Math.exp(-dt * 7));
      const doorsMoved = Math.abs(nextDoor - sim.doorOpen) > 0.001;
      if (doorsMoved) {
        sim.doorOpen = nextDoor;
        if (quality === 'high') {
          state.gl.shadowMap.needsUpdate = true;
        }
      }

      animateBatchedScene(sim.batched, sim.doorOpen, sim.elapsed, {
        zenith: ll.zenith,
        horizon: ll.horizon,
        sunDir: ll.sunDir,
        sunColor: ll.sunColor,
        sunStrength: ll.sunStrength,
        warmMultiplier: ll.warmMultiplier,
      });
    }
  });

  const preset = LIGHTING_PRESETS[lighting];
  const highlightId = selectedTableId ?? hoveredTableId;
  const highlightSeat = highlightId ? tables.get(highlightId)?.[0] : undefined;
  const highlightPos = highlightSeat ? fromZUpTuple(highlightSeat.lookAt) : null;

  return (
    <>
      <SkyDome lighting={lighting} />

      <hemisphereLight
        ref={hemiLightRef}
        color={preset.hemiSkyColor}
        groundColor={preset.hemiGroundColor}
        intensity={preset.hemiIntensity}
      />

      <object3D ref={sunTargetRef} position={[0, 0, -2]} />

      <directionalLight
        ref={sunLightRef}
        color={preset.sunColor}
        intensity={preset.sunLightIntensity}
        position={[
          preset.sunDir[0] * 48,
          preset.sunDir[1] * 48,
          preset.sunDir[2] * 48,
        ]}
        castShadow={quality === 'high' && !isMobile && !adaptiveEffectsOff}
        shadow-mapSize={[1024, 1024]}
        shadow-camera-left={-27}
        shadow-camera-right={27}
        shadow-camera-top={29}
        shadow-camera-bottom={-29}
        shadow-camera-near={0.5}
        shadow-camera-far={115}
        shadow-normalBias={0.035}
        shadow-bias={-0.00012}
        shadow-radius={2.5}
      />

      <directionalLight
        ref={facadeFillRef}
        color={preset.facadeFillColor}
        intensity={preset.facadeFillIntensity}
        position={[5, 9, 22]}
      />

      {quality === 'high' &&
        !isMobile &&
        !adaptiveEffectsOff &&
        WARM_PRACTICAL_LIGHTS.map((light, index) => (
          <pointLight
            key={index}
            ref={(el) => {
              warmLightRefs.current[index] = el;
            }}
            position={light.position}
            color={light.color}
            intensity={light.power * preset.warmMultiplier}
            distance={light.distance}
            decay={2}
          />
        ))}

      {batchedGroup && <primitive object={batchedGroup} />}

      {highlightPos && (
        <mesh
          position={[highlightPos[0], 0.032, highlightPos[2]]}
          rotation={[-Math.PI / 2, 0, 0]}
          renderOrder={2}
        >
          <ringGeometry args={[0.92, 0.965, 56]} />
          <meshBasicMaterial
            color="#B6A183"
            transparent
            opacity={selectedTableId !== null ? 0.84 : 0.45}
            depthWrite={false}
          />
        </mesh>
      )}

      <PostEffects lighting={lighting} quality={adaptiveEffectsOff || isMobile ? 'low' : quality} />
    </>
  );
}

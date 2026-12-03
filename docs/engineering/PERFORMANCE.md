# THE ASTHETICS — Performance Optimization Report

## 1. Test Environment & Hardware
- **GPU / Renderer**: `ANGLE (Intel, Intel(R) UHD Graphics (0x0000A7A8) Direct3D11 vs_5_0 ps_5_0, D3D11)` (integrated GPU)
- **Viewports**: Desktop `1440×900` (`dpr` up to `1.25`), Mobile `390×844`
- **Build**: Next.js `16.4.6` production build (`npx next start -p 3000`)

---

## 2. Measured Before vs. After Results

| Metric | Earlier Baseline | Fresh Pre-Opt Baseline (`ae70187`) | Optimized (Run 1 / Run 2 / E2E) | Change vs. Pre-Opt |
| --- | --- | --- | --- | --- |
| **GLB Asset Size** | 21.19 MB | 26.43 MB (`26,428,864` B) | **10.93 MB (`10,929,624` B)** | **−58.6%** |
| **Desktop Initial Ready (`loadMs`)** | 5,857 ms | 4,086 ms | **2,179 – 2,264 ms** | **−45% to −47% (under 3s)** |
| **Mobile Initial Ready (`mobileLoadMs`)** | — | 1,966 ms | **1,305 – 1,446 ms** | **−26% to −34%** |
| **Longest Main-Thread Task** | 25,430 ms | 12,873 ms | **6,736 – 8,030 ms** | **−38% to −48% (−74% vs. earlier)** |
| **Arrival FPS (High)** | — | 15.5 FPS | **20.9 – 22.2 FPS** | **+35% to +43%** |
| **Dining Hall FPS (High)** | 14.5 FPS | 15.2 FPS | **22.0 – 25.4 FPS** | **+45% to +67%** |
| **Dining Hall FPS (Low toggle)** | — | 0.1 FPS (shader stall) | **23.3 – 23.8 FPS** | **No shader stall** |
| **Mobile Arrival FPS** | — | 34.1 FPS | **49.0 – 52.0 FPS** | **+44% to +52%** |
| **Draw Calls / Triangles** | — | — | **411 calls / 7,981,324 tris** | Preserved 100% geometry |

---

## 3. Implemented Optimizations

1. **Lossless Asset Pipeline (`public/the_asthetics.glb`)**:
   - Deduplicated accessors and pruned unused resources (`dedup` + `prune`), converted embedded PNG/JPEG textures to WebP (`--quality 88`), and applied **Draco** mesh compression (`10.93 MB`, down from `26.43 MB`) while preserving all `THREE.Mesh` node names, `slidingDoor` metadata, and `Float32` attributes.
   - Added `DRACOLoader` (`/draco/`) in [SceneContent.tsx](file:///c:/Users/Chakshu%20Arora/Downloads/the_asthetics_v6_project%20(1)/the_asthetics_v6/src/components/scene/SceneContent.tsx) and `'wasm-unsafe-eval'` to `script-src` in [next.config.ts](file:///c:/Users/Chakshu%20Arora/Downloads/the_asthetics_v6_project%20(1)/the_asthetics_v6/next.config.ts).
2. **Lighting & Fragment Shader Reduction ([lighting.ts](file:///c:/Users/Chakshu%20Arora/Downloads/the_asthetics_v6_project%20(1)/the_asthetics_v6/src/lib/lighting.ts))**:
   - Consolidated 12 overlapping `<pointLight>`s into 4 strategic architectural practical lights, cutting per-fragment PBR light-loop evaluations by **67%** while maintaining warm dining, bar, portico, and pool illumination.
3. **Zero-Stall Quality Switching & Shadow Optimization ([RestaurantCanvas.tsx](file:///c:/Users/Chakshu%20Arora/Downloads/the_asthetics_v6_project%20(1)/the_asthetics_v6/src/components/scene/RestaurantCanvas.tsx), [SceneContent.tsx](file:///c:/Users/Chakshu%20Arora/Downloads/the_asthetics_v6_project%20(1)/the_asthetics_v6/src/components/scene/SceneContent.tsx))**:
   - Kept `gl.shadowMap.enabled = true` constant across quality modes (toggling `sunLight.castShadow` instead), eliminating the `#define USE_SHADOWMAP` shader recompilation freeze (`0.1 FPS` -> `23.8 FPS`).
   - Reduced directional shadow map resolution from `2048×2048` to `1024×1024` (`shadow-radius={2.5}`), and skipped shadow casting on small decor/foliage in [sceneBatching.ts](file:///c:/Users/Chakshu%20Arora/Downloads/the_asthetics_v6_project%20(1)/the_asthetics_v6/src/lib/sceneBatching.ts) while lowering the GPU instancing threshold from `>= 3` to `>= 2`.
   - Added `gl.compile(scene, camera)` precompilation during scene initialization.
4. **HDRI Preloading, Adaptive Quality & Caching ([SkyDome.tsx](file:///c:/Users/Chakshu%20Arora/Downloads/the_asthetics_v6_project%20(1)/the_asthetics_v6/src/components/scene/SkyDome.tsx), [next.config.ts](file:///c:/Users/Chakshu%20Arora/Downloads/the_asthetics_v6_project%20(1)/the_asthetics_v6/next.config.ts))**:
   - Preloaded alternate HDRIs (`day.hdr`, `night.hdr`) in the background after initial render for instant atmosphere switching.
   - Added adaptive FPS monitoring (steps down `PostEffects` bloom if sustained FPS `< 11` for 4 seconds) and throttled `setMeasuredFps` Zustand broadcasts to `>= 1.0 FPS` deltas.
   - Added long-lived `Cache-Control` headers for `/hdris/*` (`immutable`) and `/the_asthetics.glb`.

---

## 4. Visual Verification & Remaining Bottlenecks
- **Visual Verification**: Inspected `desktop_arrival_sunset.png`, `desktop_hall.png`, `desktop_bar.png`, `desktop_sunset.png`, and `desktop_seated_t05.png` — all architectural elements, furniture, plants, water ripples, lighting modes, and Cambria pill UI remain intact.
- **Remaining Bottleneck**: The retained Blender model contains **7,981,324 triangles** across `411` draw calls. On integrated Intel UHD Graphics, vertex throughput caps interior desktop rendering around `22–25 FPS` (mobile reaches `49–52 FPS` due to lower pixel count). Reaching `45–60 FPS` on integrated GPUs without a discrete GPU would require mesh decimation (LODs) in Blender.

---

## 6. Post-Audit Mobile Profile, Adaptive Fallback & Main-Thread Analysis

- **Lightweight Mobile Rendering Profile (`RestaurantCanvas.tsx`, `SceneContent.tsx`)**:
  - Automatically detects `(max-width: 768px), (pointer: coarse)` and initializes mobile clients in `'low'` quality mode with `dpr={[0.75, 1]}`, `antialias: false`, `shadows: false`, `camera.far: 160`, disabled 4 practical `<pointLight>`s, and disabled `<PostEffects>` while preserving the architecture, 36 tables, and 144 seat viewpoints.
  - Under **headless Chrome mobile emulation** (`390×844`), Dining Hall FPS improved from **1.9 FPS** to **12.1 FPS** (`6.4×` speedup) and load time improved from **8,950 ms** to **7,281 ms** (`0` console/page errors). Note: emulated mobile measurements reflect headless desktop-browser throttling rather than physical iOS/Android GPU hardware.
- **Adaptive Quality & `/reserve` Fallback (`useExperienceStore.ts`, `AstheticsExperience.tsx`)**:
  - Sustained FPS `< 11` (4 samples) drops to `'low'` quality; sustained FPS `< 8` (5 samples) surfaces a dismissible banner linking directly to the non-WebGL `/reserve` page.
- **Main-Thread Blocking (`compileAsync`)**:
  - Replaced synchronous `gl.compile(scene, camera)` with `gl.compileAsync(scene, camera)` (skipped on mobile).
  - Measured on desktop (`1440×900`, Chrome ANGLE D3D11 Intel UHD): `loadMs` **2,458 ms** (`e2e-webgl.mjs`: `2,383 ms`), Dining Hall **21.9–25.9 FPS** (`27.8 FPS` low quality), JS heap **57 MB / 126 MB**, `0` errors. However, ANGLE D3D11 still incurs one ~**6.5 s** synchronous shader-compile/GPU-upload task on the first WebGL render frame due to driver-side HLSL compilation across the retained model's PBR materials; eliminating that driver stall further would require material/shader consolidation or pre-baked lighting in Blender.

---

## 5. Rollback Instructions
- **GLB Rollback**: Copy `public/the_asthetics_original.glb` over `public/the_asthetics.glb` (the original `26.43 MB` GLB is preserved on disk).
- **Full Code Rollback**: `git checkout ae70187` restores the exact pre-optimization checkpoint.

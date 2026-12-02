import type { DiningZone, Seat, SeatZone, Vec3Tuple, XZTuple } from '@/types/asthetics';

// Floor coordinates are in Three.js X/Z metres. Conservative furniture and pool footprints.
export const ZONE_ANCHORS: Record<DiningZone, XZTuple> = {
  arrival: [0, 20],
  hall: [0, 4.7],
  terrace: [0, -10],
  sunset: [0, -18],
  bar: [-7.3, 3.2],
};

export const ORIGIN_POSITION: Vec3Tuple = [0, 2.5, 29];
export const INTRO_TARGET: Vec3Tuple = [0, 4.2, 6.8];
export const EYE_HEIGHT = 1.65;

export const ZONE_LABELS: Record<DiningZone, string> = {
  arrival: 'ARRIVAL',
  hall: 'DINING HALL',
  bar: 'THE BAR',
  terrace: 'OCEAN TERRACE',
  sunset: 'SUNSET DECK',
};

export const SEAT_ZONE_LABELS: Record<SeatZone, string> = {
  Window: 'WINDOW SEATING',
  Dining: 'MAIN DINING HALL',
  Terrace: 'OCEAN TERRACE',
  Sunset: 'SUNSET DECK',
};

/**
 * Converts Blender Z-up coordinates [x, y, z] into Three.js Y-up coordinates [x, z, -y].
 */
export function fromZUpTuple(coord: Vec3Tuple): Vec3Tuple {
  return [coord[0], coord[2], -coord[1]];
}

export function getZoneFromPosition(x: number, z: number): DiningZone {
  if (z > 7.5) return 'arrival';
  if (z < -13.8) return 'sunset';
  if (z < -7.4) return 'terrace';
  if (x < -3 && z > 2.7) return 'bar';
  return 'hall';
}

export function shouldDoorsOpen(x: number, z: number): boolean {
  return Math.abs(z - 7.1) < 4 && Math.abs(x) < 2.3;
}

export interface NavigationTable {
  x: number;
  z: number;
  id: number;
}

export interface NavigationEngine {
  free: (x: number, z: number) => boolean;
  path: (a: XZTuple, b: XZTuple) => XZTuple[] | null;
  line: (a: XZTuple, b: XZTuple) => boolean;
  approach: (seat: Seat) => XZTuple;
  nearestPoint: (x: number, z: number) => XZTuple;
  tables: NavigationTable[];
}

const STEP = 0.25;
const X0 = -14;
const Z0 = -22.5;
const NX = 113;
const NZ = 211;

const DIRECTIONS: ReadonlyArray<readonly [number, number]> = [
  [1, 0],
  [-1, 0],
  [0, 1],
  [0, -1],
  [1, 1],
  [1, -1],
  [-1, 1],
  [-1, -1],
];

export function makeNavigation(seats: Seat[]): NavigationEngine {
  const uniqueByTable = new Map<number, Seat>();
  for (const s of seats) {
    if (!uniqueByTable.has(s.tableId)) {
      uniqueByTable.set(s.tableId, s);
    }
  }

  const tables: NavigationTable[] = Array.from(uniqueByTable.values()).map((s) => ({
    x: s.lookAt[0],
    z: -s.lookAt[1],
    id: s.tableId,
  }));

  const rect = (x: number, z: number, a: number, b: number, c: number, d: number): boolean =>
    x > a && x < b && z > c && z < d;

  function free(x: number, z: number): boolean {
    if (!Number.isFinite(x + z)) return false;
    if (z > 7.65) {
      if (Math.abs(x) > 3.05 || z > 30) return false;
    } else if (z > 6.65) {
      if (Math.abs(x) > 0.9) return false;
    } else if (z > -6.45) {
      if (Math.abs(x) > 12.6) return false;
    } else if (z > -7.45) {
      if (Math.abs(x) > 0.69) return false;
    } else if (z > -11.3) {
      if (Math.abs(x) > 12.6) return false;
    } else if (z > -13.8) {
      if (Math.abs(x) > 0.48) return false;
    } else if (z < -22.1 || Math.abs(x) > 13.8) {
      return false;
    }

    if (rect(x, z, -12.7, -2.35, 4.3, 6.35)) return false;
    for (const t of tables) {
      if (Math.abs(x - t.x) < 1.25 && Math.abs(z - t.z) < 1.25) return false;
    }
    return true;
  }

  const coord = (i: number): XZTuple => [X0 + (i % NX) * STEP, Z0 + Math.floor(i / NX) * STEP];

  const valid = new Uint8Array(NX * NZ);
  for (let i = 0; i < valid.length; i++) {
    const [cx, cz] = coord(i);
    valid[i] = free(cx, cz) ? 1 : 0;
  }

  function nearest(x: number, z: number): number {
    let best = -1;
    let dist = Infinity;
    for (let i = 0; i < valid.length; i++) {
      if (valid[i]) {
        const [a, b] = coord(i);
        const d = (a - x) ** 2 + (b - z) ** 2;
        if (d < dist) {
          dist = d;
          best = i;
        }
      }
    }
    return best;
  }

  function line(a: XZTuple, b: XZTuple): boolean {
    const d = Math.hypot(a[0] - b[0], a[1] - b[1]);
    const n = Math.max(1, Math.ceil(d / 0.075));
    for (let j = 0; j <= n; j++) {
      const t = j / n;
      if (!free(a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t)) {
        return false;
      }
    }
    return true;
  }

  function path(a: XZTuple, b: XZTuple): XZTuple[] | null {
    const start = nearest(a[0], a[1]);
    const goal = nearest(b[0], b[1]);
    if (start < 0 || goal < 0) return null;

    const cost = new Float32Array(valid.length).fill(Infinity);
    const parent = new Int32Array(valid.length).fill(-1);
    const closed = new Uint8Array(valid.length);
    const open: Array<[number, number]> = [];
    const [gx, gz] = coord(goal);
    const heuristic = (i: number): number => {
      const [x, z] = coord(i);
      return Math.hypot(x - gx, z - gz);
    };

    cost[start] = 0;
    open.push([start, heuristic(start)]);

    while (open.length) {
      let k = 0;
      for (let i = 1; i < open.length; i++) {
        if (open[i][1] < open[k][1]) k = i;
      }
      const [u] = open.splice(k, 1)[0];
      if (closed[u]) continue;
      closed[u] = 1;
      if (u === goal) break;

      const ux = u % NX;
      const uz = Math.floor(u / NX);
      const uCoord = coord(u);

      for (const [dx, dz] of DIRECTIONS) {
        const ix = ux + dx;
        const iz = uz + dz;
        if (ix < 0 || ix >= NX || iz < 0 || iz >= NZ) continue;
        const v = iz * NX + ix;
        if (!valid[v] || closed[v]) continue;
        const vCoord = coord(v);
        if (!line(uCoord, vCoord)) continue;
        const nextCost = cost[u] + Math.hypot(dx, dz) * STEP;
        if (nextCost < cost[v]) {
          cost[v] = nextCost;
          parent[v] = u;
          open.push([v, nextCost + heuristic(v)]);
        }
      }
    }

    if (start !== goal && parent[goal] < 0) return null;

    const raw: XZTuple[] = [];
    for (let p = goal; p >= 0; p = parent[p]) {
      raw.push(coord(p));
      if (p === start) break;
    }
    raw.reverse();

    const out: XZTuple[] = [raw[0]];
    let i = 0;
    while (i < raw.length - 1) {
      let j = raw.length - 1;
      while (j > i + 1 && !line(raw[i], raw[j])) j--;
      out.push(raw[j]);
      i = j;
    }
    return out;
  }

  function approach(seat: Seat): XZTuple {
    const x = seat.position[0];
    const z = -seat.position[1];
    const tx = seat.lookAt[0];
    const tz = -seat.lookAt[1];
    const dx = x - tx;
    const dz = z - tz;
    const len = Math.hypot(dx, dz) || 1;
    return [tx + (dx / len) * 1.62, tz + (dz / len) * 1.62];
  }

  return {
    free,
    path,
    line,
    approach,
    nearestPoint: (x: number, z: number) => coord(nearest(x, z)),
    tables,
  };
}

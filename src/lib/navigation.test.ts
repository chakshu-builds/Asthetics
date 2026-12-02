import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import type { SeatCoordinatesPayload } from '@/types/asthetics';
import {
  ZONE_ANCHORS,
  fromZUpTuple,
  getZoneFromPosition,
  makeNavigation,
  shouldDoorsOpen,
} from './navigation';

const seatFile = path.resolve(__dirname, '../../public/seat_coordinates.json');
const payload = JSON.parse(fs.readFileSync(seatFile, 'utf8')) as SeatCoordinatesPayload;

describe('navigation engine and seat dataset', () => {
  it('preserves all 36 tables and 144 seats with expected zones', () => {
    expect(payload.tableCount).toBe(36);
    expect(payload.seats).toHaveLength(144);

    const byTable = new Map<number, number>();
    const seatIds = new Set<string>();
    for (const s of payload.seats) {
      byTable.set(s.tableId, (byTable.get(s.tableId) ?? 0) + 1);
      seatIds.add(s.seatId);
    }

    expect(byTable.size).toBe(36);
    expect(seatIds.size).toBe(144);
    for (let id = 1; id <= 36; id++) {
      expect(byTable.get(id)).toBe(4);
    }
  });

  it('converts Blender Z-up coordinates to Three.js Y-up accurately', () => {
    const converted = fromZUpTuple([2.63, 5, 1.18]);
    expect(converted[0]).toBeCloseTo(2.63);
    expect(converted[1]).toBeCloseTo(1.18);
    expect(converted[2]).toBeCloseTo(-5);
  });

  it('enforces collision boundaries for walls, bar, and twin pools', () => {
    const nav = makeNavigation(payload.seats);
    // Arrival plaza center is free
    expect(nav.free(0, 20)).toBe(true);
    // Outside arrival walkway is blocked
    expect(nav.free(5, 20)).toBe(false);
    // Entrance vestibule center is free, side walls blocked
    expect(nav.free(0, 7.1)).toBe(true);
    expect(nav.free(1.5, 7.1)).toBe(false);
    // Bar counter footprint is blocked
    expect(nav.free(-7.5, 5.2)).toBe(false);
    // Twin pool areas (z between -11.3 and -13.8, x != 0) are blocked; center bridge is free
    expect(nav.free(0, -12.5)).toBe(true);
    expect(nav.free(-6, -12.5)).toBe(false);
    expect(nav.free(6, -12.5)).toBe(false);
  });

  it('computes valid walking routes from arrival to every zone anchor', () => {
    const nav = makeNavigation(payload.seats);
    for (const [zone, anchor] of Object.entries(ZONE_ANCHORS)) {
      const p = nav.path(ZONE_ANCHORS.arrival, anchor);
      expect(p, `Route to zone ${zone}`).not.toBeNull();
      expect(p!.length).toBeGreaterThan(0);
    }
  });

  it('computes valid walking routes from arrival to every one of the 144 seats', () => {
    const nav = makeNavigation(payload.seats);
    for (const seat of payload.seats) {
      const target = nav.approach(seat);
      const snapped = nav.nearestPoint(target[0], target[1]);
      expect(nav.free(snapped[0], snapped[1]), `Snapped approach free for ${seat.seatId}`).toBe(true);
      const p = nav.path(ZONE_ANCHORS.arrival, target);
      expect(p, `Route reachable for ${seat.seatId}`).not.toBeNull();
      expect(p!.length).toBeGreaterThan(1);
    }
  });

  it('detects zones and entrance door proximity consistently', () => {
    expect(getZoneFromPosition(0, 20)).toBe('arrival');
    expect(getZoneFromPosition(0, 4.7)).toBe('hall');
    expect(getZoneFromPosition(-7.3, 3.2)).toBe('bar');
    expect(getZoneFromPosition(0, -10)).toBe('terrace');
    expect(getZoneFromPosition(0, -18)).toBe('sunset');

    expect(shouldDoorsOpen(0, 7.1)).toBe(true);
    expect(shouldDoorsOpen(0, 20)).toBe(false);
  });
});

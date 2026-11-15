import { describe, expect, it } from 'vitest';

import {
  UnitLinkRow,
  dominantStatus,
  emptyCounts,
  groupBuildings,
  toPlanUnits,
  toStatus,
} from './master-plan-view.helpers';

const tower = { id: 'tower', name: 'Tower B' };
const annex = { id: 'annex', name: 'Annex A' };

const floor = (id: string, name: string, asset = tower, extra: Record<string, unknown> = {}) => ({
  id,
  name,
  asset,
  ...extra,
});

const link = (
  unitId: string,
  number: string,
  f: ReturnType<typeof floor> | null,
  status?: string,
): UnitLinkRow => ({
  id: `link-${unitId}`,
  unit: {
    id: unitId,
    name: `Unit ${number}`,
    assignedNumber: number,
    area: '120.50',
    floor: f,
    currentStatus: status ? { status, createdAt: '2026-10-01T09:00:00' } : null,
  },
});

describe('toStatus', () => {
  it('keeps the statuses the backend knows', () => {
    expect(toStatus('SOLD')).toBe('SOLD');
    expect(toStatus('UNDER_MAINTENANCE')).toBe('UNDER_MAINTENANCE');
  });

  it('treats a missing or unknown status as none', () => {
    expect(toStatus(null)).toBe('NONE');
    expect(toStatus('VACANT')).toBe('NONE');
    expect(toStatus('NONE')).toBe('NONE');
  });
});

describe('toPlanUnits', () => {
  it('reads areas as numbers and shows a unit linked twice once', () => {
    const f = floor('f1', 'Floor 1');
    const units = toPlanUnits([link('u1', '101', f, 'SOLD'), link('u1', '101', f, 'SOLD')]);
    expect(units).toHaveLength(1);
    expect(units[0].area).toBe(120.5);
    expect(units[0].status).toBe('SOLD');
  });

  it('skips rows without a unit', () => {
    expect(toPlanUnits([{ id: 'x', unit: null }, {}])).toEqual([]);
    expect(toPlanUnits(undefined)).toEqual([]);
  });
});

describe('groupBuildings', () => {
  it('stacks floors top first with the base floor last, units by number', () => {
    const ground = floor('g', 'Ground', tower, { isBaseFloor: true });
    const f2 = floor('f2', 'Floor 2');
    const f10 = floor('f10', 'Floor 10');
    const [b] = groupBuildings([
      link('u1', '10', ground, 'AVAILABLE'),
      link('u2', '2', ground, 'RESERVED'),
      link('u3', '201', f2),
      link('u4', '1001', f10, 'SOLD'),
    ]);

    expect(b.floors.map((f) => f.name)).toEqual(['Floor 10', 'Floor 2', 'Ground']);
    expect(b.floors[2].units.map((u) => u.number)).toEqual(['2', '10']);
    expect(b.unitCount).toBe(4);
    expect(b.counts.NONE).toBe(1);
  });

  it('places a building at the first floor with coordinates', () => {
    const [b] = groupBuildings([
      link('u1', '1', floor('f1', 'Floor 1')),
      link('u2', '2', floor('f2', 'Floor 2', tower, { latitude: '-6.8160', longitude: 39.27 })),
    ]);
    expect([b.lat, b.lng]).toEqual([-6.816, 39.27]);
  });

  it('orders buildings by name and puts units without a floor last', () => {
    const buildings = groupBuildings([
      link('u1', '1', floor('t1', 'Floor 1', tower)),
      link('u2', '1', null),
      link('u3', '1', floor('a1', 'Floor 1', annex)),
    ]);
    expect(buildings.map((b) => b.name)).toEqual(['Annex A', 'Tower B', 'Building not set']);
    expect(buildings[0].lat).toBeNull();
  });
});

describe('dominantStatus', () => {
  it('picks the most common status, the earlier one on a tie', () => {
    const counts = { ...emptyCounts(), SOLD: 3, OCCUPIED: 3, AVAILABLE: 1 };
    expect(dominantStatus(counts)).toBe('SOLD');
  });
});

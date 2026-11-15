/**
 * Turns a master plan's unit links into what the Plan & Units tab draws: the
 * units with their current status, grouped into buildings and floors, and the
 * counts per status.
 *
 * Units carry no coordinates (the DBA dropped them from `units`), so a unit is
 * placed through its floor: the floor's latitude/longitude, and the floor's
 * asset as the building.
 */

/** The labels of `remis_core_schema.units_statuses`, plus none recorded yet. */
export type PlanStatus = 'AVAILABLE' | 'RESERVED' | 'SOLD' | 'OCCUPIED' | 'UNDER_MAINTENANCE' | 'NONE';

export interface StatusStyle {
  label: string;
  /** Fill of the unit box. */
  bg: string;
  /** Text on the fill; at least 4.5:1 against `bg`. */
  fg: string;
  /** Edge of the box, legend swatch and map dot. */
  swatch: string;
}

/**
 * Sold and Occupied are both blue but far apart in lightness, so they stay
 * distinguishable without relying on hue.
 */
export const STATUS_STYLES: Record<PlanStatus, StatusStyle> = {
  AVAILABLE: { label: 'Available', bg: '#d7f0df', fg: '#00391f', swatch: '#2c8658' },
  RESERVED: { label: 'Reserved', bg: '#ffdf9f', fg: '#402d00', swatch: '#b28b2f' },
  SOLD: { label: 'Sold', bg: '#14487a', fg: '#ffffff', swatch: '#14487a' },
  OCCUPIED: { label: 'Occupied', bg: '#d3e4ff', fg: '#001c38', swatch: '#6893ca' },
  UNDER_MAINTENANCE: { label: 'Under maintenance', bg: '#f6d3d0', fg: '#5c1a1d', swatch: '#b3423c' },
  NONE: { label: 'No status', bg: '#eceff2', fg: '#2c3a47', swatch: '#8a96a3' },
};

export const STATUS_ORDER: PlanStatus[] = [
  'AVAILABLE',
  'RESERVED',
  'SOLD',
  'OCCUPIED',
  'UNDER_MAINTENANCE',
  'NONE',
];

/** One row of `unitMasterPlansByMasterPlan`, as far as this tab reads it. */
export interface UnitLinkRow {
  id?: string;
  unit?: {
    id?: string;
    name?: string;
    assignedNumber?: string;
    area?: number | string | null;
    netArea?: number | string | null;
    grossArea?: number | string | null;
    floor?: {
      id?: string;
      name?: string;
      assignedNumber?: string;
      isBaseFloor?: boolean | null;
      latitude?: number | string | null;
      longitude?: number | string | null;
      asset?: { id?: string; name?: string } | null;
    } | null;
    currentStatus?: { status?: string | null; createdAt?: string | null } | null;
  } | null;
}

export interface PlanUnit {
  id: string;
  name: string;
  number: string;
  area: number | null;
  netArea: number | null;
  grossArea: number | null;
  status: PlanStatus;
  since: string | null;
  floorId: string;
  floorName: string;
  buildingId: string;
  buildingName: string;
}

export interface PlanFloor {
  id: string;
  name: string;
  isBase: boolean;
  units: PlanUnit[];
}

export interface PlanBuilding {
  id: string;
  name: string;
  /** From the first of its floors that has coordinates; null when none has. */
  lat: number | null;
  lng: number | null;
  /** Top floor first, base floor last, as a building is drawn. */
  floors: PlanFloor[];
  counts: Record<PlanStatus, number>;
  unitCount: number;
}

const NO_BUILDING = 'none';

export const toNumber = (value: unknown): number | null => {
  if (value === null || value === undefined || value === '') return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
};

export const toStatus = (value?: string | null): PlanStatus =>
  value && value in STATUS_STYLES && value !== 'NONE' ? (value as PlanStatus) : 'NONE';

export const emptyCounts = (): Record<PlanStatus, number> =>
  STATUS_ORDER.reduce(
    (acc, s) => ({ ...acc, [s]: 0 }),
    {} as Record<PlanStatus, number>,
  );

/** The linked units, one each: a unit linked twice is shown once. */
export const toPlanUnits = (rows: UnitLinkRow[] | null | undefined): PlanUnit[] => {
  const seen = new Set<string>();
  const units: PlanUnit[] = [];
  for (const row of rows ?? []) {
    const u = row?.unit;
    if (!u?.id || seen.has(u.id)) continue;
    seen.add(u.id);
    const floor = u.floor;
    units.push({
      id: u.id,
      name: u.name ?? '',
      number: u.assignedNumber ?? u.name ?? '',
      area: toNumber(u.area),
      netArea: toNumber(u.netArea),
      grossArea: toNumber(u.grossArea),
      status: toStatus(u.currentStatus?.status),
      since: u.currentStatus?.createdAt ?? null,
      floorId: floor?.id ?? `${NO_BUILDING}-floor`,
      floorName: floor?.name ?? 'Floor not set',
      buildingId: floor?.asset?.id ?? NO_BUILDING,
      buildingName: floor?.asset?.name ?? 'Building not set',
    });
  }
  return units;
};

const byNameNumeric = (a: string, b: string) =>
  a.localeCompare(b, undefined, { numeric: true, sensitivity: 'base' });

/**
 * Buildings by name, each with its floors stacked top first and the base floor
 * at the bottom; units along a floor by number.
 */
export const groupBuildings = (rows: UnitLinkRow[] | null | undefined): PlanBuilding[] => {
  const units = toPlanUnits(rows);
  const floorsMeta = new Map<string, NonNullable<NonNullable<UnitLinkRow['unit']>['floor']>>();
  for (const row of rows ?? []) {
    const f = row?.unit?.floor;
    if (f?.id && !floorsMeta.has(f.id)) floorsMeta.set(f.id, f);
  }

  const buildings = new Map<string, PlanBuilding>();
  const floors = new Map<string, PlanFloor>();

  for (const unit of units) {
    let building = buildings.get(unit.buildingId);
    if (!building) {
      building = {
        id: unit.buildingId,
        name: unit.buildingName,
        lat: null,
        lng: null,
        floors: [],
        counts: emptyCounts(),
        unitCount: 0,
      };
      buildings.set(unit.buildingId, building);
    }
    building.counts[unit.status]++;
    building.unitCount++;

    const floorKey = `${unit.buildingId}/${unit.floorId}`;
    let floor = floors.get(floorKey);
    if (!floor) {
      const meta = floorsMeta.get(unit.floorId);
      floor = { id: unit.floorId, name: unit.floorName, isBase: !!meta?.isBaseFloor, units: [] };
      floors.set(floorKey, floor);
      building.floors.push(floor);
      const lat = toNumber(meta?.latitude);
      const lng = toNumber(meta?.longitude);
      if (building.lat === null && lat !== null && lng !== null) {
        building.lat = lat;
        building.lng = lng;
      }
    }
    floor.units.push(unit);
  }

  for (const building of buildings.values()) {
    for (const floor of building.floors) {
      floor.units.sort((a, b) => byNameNumeric(a.number, b.number));
    }
    building.floors.sort((a, b) => {
      if (a.isBase !== b.isBase) return a.isBase ? 1 : -1;
      return byNameNumeric(b.name, a.name);
    });
  }

  return [...buildings.values()].sort((a, b) => {
    if ((a.id === NO_BUILDING) !== (b.id === NO_BUILDING)) return a.id === NO_BUILDING ? 1 : -1;
    return byNameNumeric(a.name, b.name);
  });
};

/** The status most of a building's units share; ties go to the earlier in STATUS_ORDER. */
export const dominantStatus = (counts: Record<PlanStatus, number>): PlanStatus =>
  STATUS_ORDER.reduce((best, s) => (counts[s] > counts[best] ? s : best), STATUS_ORDER[0]);

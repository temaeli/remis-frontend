/**
 * The shape every module's dashboard query answers with (backend
 * `ModuleDashboard`): headline tiles, breakdowns and monthly trends, all counts
 * from the module's repository counters.
 */
export interface DashboardTile {
  key: string;
  label: string;
  value: number | null;
  /** A short line under the number, e.g. "this month". */
  hint?: string | null;
  /** Shown after the number, e.g. a currency. */
  unit?: string | null;
  /** good | warn | bad | neutral: the tile's accent. */
  tone?: string | null;
}

export interface DashboardSlice {
  key: string;
  label: string;
  count: number;
}

export interface DashboardBreakdown {
  key: string;
  title: string;
  /** What the counts are of, e.g. "status records, not current statuses". */
  note?: string | null;
  slices: DashboardSlice[];
}

export interface DashboardPoint {
  /** The month, as YYYY-MM. */
  period: string;
  count: number;
}

export interface DashboardSeries {
  key: string;
  title: string;
  points: DashboardPoint[];
}

export interface ModuleDashboard {
  module: string;
  generatedAt?: string;
  tiles: DashboardTile[];
  breakdowns: DashboardBreakdown[];
  trends: DashboardSeries[];
}

/** The fields to select, shared by every module's dashboard query. */
export const MODULE_DASHBOARD_FIELDS = `
  module
  generatedAt
  tiles { key label value hint unit tone }
  breakdowns { key title note slices { key label count } }
  trends { key title points { period count } }
`;

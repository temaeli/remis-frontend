import { DatePipe, DecimalPipe } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  OnDestroy,
  afterNextRender,
  computed,
  effect,
  inject,
  input,
  signal,
  viewChild,
} from '@angular/core';
import { RouterLink } from '@angular/router';
import { FetchService } from '@shared/fetch/fetch.service';
import { Lookup } from '@shared/lookup';
import { gql } from '@apollo/client/core';
import * as L from 'leaflet';

import {
  PlanBuilding,
  PlanStatus,
  PlanUnit,
  STATUS_ORDER,
  STATUS_STYLES,
  StatusStyle,
  UnitLinkRow,
  dominantStatus,
  emptyCounts,
  groupBuildings,
  toNumber,
} from './master-plan-view.helpers';

/**
 * The units linked to one master plan, with what the Plan & Units tab needs of
 * each: its areas, its floor and building (and through the floor, where it
 * is), and its newest status record.
 */
export const MASTER_PLAN_UNITS = gql`
  query masterPlanUnitsView($masterPlanUid: String) {
    unitMasterPlansByMasterPlan(masterPlanUid: $masterPlanUid) {
      id
      unit {
        id
        name
        assignedNumber
        area
        netArea
        grossArea
        floor {
          id
          name
          assignedNumber
          isBaseFloor
          latitude
          longitude
          asset { id name }
        }
        currentStatus { id status createdAt }
      }
    }
  }
`;

type Filter = PlanStatus | 'ALL';

const escapeHtml = (value: string): string =>
  value.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

/**
 * A master plan's Plan & Units tab: how many units it has in each status, a
 * map of where its buildings stand, and each building drawn floor by floor with
 * its units coloured by status. Picking a unit shows its details and a link to
 * its page.
 *
 * Built only on queries every environment has: the master plan's unit links
 * and the units' `currentStatus`.
 */
@Component({
  selector: 'app-master-plan-view',
  imports: [DatePipe, DecimalPipe, RouterLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './master-plan-view.html',
})
export class MasterPlanView implements OnDestroy {
  private readonly fs = inject(FetchService);

  /** The master plan record the detail page loaded: id, area, latitude, longitude. */
  readonly masterPlan = input<Lookup | undefined>();

  readonly loading = signal(true);
  readonly buildings = signal<PlanBuilding[]>([]);
  readonly filter = signal<Filter>('ALL');
  readonly selectedId = signal<string | null>(null);
  /** The building the map was last clicked on; null shows them all. */
  readonly focusId = signal<string | null>(null);

  readonly statusOrder = STATUS_ORDER;

  readonly units = computed((): PlanUnit[] =>
    this.buildings().flatMap((b) => b.floors.flatMap((f) => f.units)),
  );

  readonly counts = computed(() => {
    const counts = emptyCounts();
    for (const u of this.units()) counts[u.status]++;
    return counts;
  });

  /** Every status, except No status when every unit has one. */
  readonly shownStatuses = computed(() =>
    STATUS_ORDER.filter((s) => s !== 'NONE' || this.counts().NONE > 0),
  );

  readonly unitArea = computed(() =>
    this.units().reduce((sum, u) => sum + (u.area ?? 0), 0),
  );

  readonly planArea = computed(() => toNumber(this.masterPlan()?.['area']));

  readonly selected = computed(() => this.units().find((u) => u.id === this.selectedId()) ?? null);

  readonly visibleBuildings = computed(() => {
    const focus = this.focusId();
    return focus ? this.buildings().filter((b) => b.id === focus) : this.buildings();
  });

  readonly focusName = computed(
    () => this.buildings().find((b) => b.id === this.focusId())?.name ?? null,
  );

  readonly unplacedCount = computed(() => this.buildings().filter((b) => b.lat === null).length);

  private readonly planPoint = computed((): L.LatLngTuple | null => {
    const lat = toNumber(this.masterPlan()?.['latitude']);
    const lng = toNumber(this.masterPlan()?.['longitude']);
    return lat !== null && lng !== null ? [lat, lng] : null;
  });

  private readonly mapHost = viewChild<ElementRef<HTMLDivElement>>('mapHost');
  private map?: L.Map;
  private layer?: L.LayerGroup;
  private loadedFor?: string;
  private fittedFor?: string;

  constructor() {
    effect(() => {
      const uid = this.masterPlan()?.id;
      if (uid && uid !== this.loadedFor) {
        this.loadedFor = uid;
        void this.load(uid);
      }
    });

    afterNextRender(() => this.initMap());

    effect(() => this.drawMap(this.buildings(), this.planPoint(), this.focusId()));
  }

  ngOnDestroy(): void {
    this.map?.remove();
    this.map = undefined;
  }

  style(status: PlanStatus): StatusStyle {
    return STATUS_STYLES[status];
  }

  setFilter(filter: Filter): void {
    this.filter.set(filter);
  }

  dimmed(unit: PlanUnit): boolean {
    const f = this.filter();
    return f !== 'ALL' && f !== unit.status;
  }

  select(unit: PlanUnit): void {
    this.selectedId.set(this.selectedId() === unit.id ? null : unit.id);
  }

  showAllBuildings(): void {
    this.focusId.set(null);
  }

  share(count: number): number {
    const total = this.units().length;
    return total ? Math.round((count / total) * 100) : 0;
  }

  unitLabel(unit: PlanUnit): string {
    return `Unit ${unit.number}, ${STATUS_STYLES[unit.status].label}`;
  }

  private async load(masterPlanUid: string): Promise<void> {
    this.loading.set(true);
    const rows: UnitLinkRow[] | undefined = await this.fs.fetch({
      query: MASTER_PLAN_UNITS,
      variables: { masterPlanUid },
      showLoading: false,
    });
    this.buildings.set(groupBuildings(rows));
    this.selectedId.set(null);
    this.focusId.set(null);
    this.loading.set(false);
  }

  private initMap(): void {
    const host = this.mapHost()?.nativeElement;
    if (!host || this.map) return;

    // Tanzania until the data arrives and the map fits it.
    this.map = L.map(host, { center: [-6.369, 34.888], zoom: 6 });
    const streets = L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 19,
      attribution: '© OpenStreetMap contributors',
    });
    const satellite = L.tileLayer(
      'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',
      { maxZoom: 19, attribution: 'Imagery © Esri, Maxar, Earthstar Geographics' },
    );
    streets.addTo(this.map);
    L.control
      .layers({ Streets: streets, Satellite: satellite }, undefined, { position: 'topright' })
      .addTo(this.map);

    this.drawMap(this.buildings(), this.planPoint(), this.focusId());
  }

  private drawMap(
    buildings: PlanBuilding[],
    planPoint: L.LatLngTuple | null,
    focusId: string | null,
  ): void {
    const map = this.map;
    if (!map) return;

    this.layer?.remove();
    const layer = L.layerGroup().addTo(map);
    this.layer = layer;
    const points: L.LatLngTuple[] = [];

    if (planPoint) {
      points.push(planPoint);
      L.circleMarker(planPoint, {
        radius: 8,
        color: '#5c4300',
        weight: 2,
        fillColor: '#edc05f',
        fillOpacity: 1,
      })
        .bindTooltip('Master plan point')
        .addTo(layer);
    }

    for (const b of buildings) {
      if (b.lat === null || b.lng === null) continue;
      const point: L.LatLngTuple = [b.lat, b.lng];
      points.push(point);
      const focused = focusId === b.id;
      const lines = STATUS_ORDER.filter((s) => b.counts[s] > 0)
        .map((s) => `<div>${STATUS_STYLES[s].label}: <b>${b.counts[s]}</b></div>`)
        .join('');
      L.circleMarker(point, {
        radius: Math.min(9 + b.unitCount / 2, 22),
        color: focused ? '#001c38' : '#ffffff',
        weight: focused ? 4 : 2,
        fillColor: STATUS_STYLES[dominantStatus(b.counts)].swatch,
        fillOpacity: 0.95,
      })
        .bindTooltip(
          `<div><b>${escapeHtml(b.name)}</b> · ${b.unitCount} ${b.unitCount === 1 ? 'unit' : 'units'}</div>${lines}`,
        )
        .on('click', () => {
          this.focusId.set(b.id);
          document.getElementById(`mp-building-${b.id}`)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
        })
        .addTo(layer);
    }

    // Fit only when the data changes, not when a building is picked.
    const fitKey = `${buildings.map((b) => b.id).join(',')}|${planPoint?.join(',') ?? ''}`;
    if (fitKey === this.fittedFor) return;
    this.fittedFor = fitKey;

    if (points.length > 1) {
      map.fitBounds(L.latLngBounds(points), { padding: [40, 40], maxZoom: 18 });
    } else if (points.length === 1) {
      map.setView(points[0], 17);
    }
  }
}

import {
  AfterViewInit,
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  OnDestroy,
  inject,
  signal,
} from '@angular/core';
import { AsyncPipe } from '@angular/common';
import { Router, RouterLink } from '@angular/router';
import { MatIcon } from '@angular/material/icon';
import { SettingsService } from '@core/settings/settings.service';
import { AuthService } from '@routes/auth/auth.service';
import { dateText } from '@routes/unit-management/inspection/date-text';

import { PublicUnit, PublishedUnitsService, rememberUnitToApplyFor } from './published-units';

interface UnitLayout {
  x: number;
  y: number;
  w: number;
  h: number;
}

const STATUS_META = {
  avail: { cls: 'u-avail', pill: 'st-avail', label: 'Available' },
  resv: { cls: 'u-resv', pill: 'st-resv', label: 'Reserved' },
  sold: { cls: 'u-sold', pill: 'st-sold', label: 'Sold' },
} as const;

interface NeighborPlot {
  id: string;
  code: string;
  status: 'avail' | 'resv' | 'sold';
  use: string;
  distance: string;
  frontage: string;
}

// Layout on the 340x240 neighbourhood-map viewBox — road strip runs along the bottom.
const NEIGHBOR_LAYOUT: UnitLayout[] = [
  { x: 8, y: 8, w: 100, h: 90 },
  { x: 118, y: 8, w: 100, h: 90 },
  { x: 228, y: 8, w: 104, h: 90 },
  { x: 8, y: 108, w: 100, h: 87 },
  { x: 228, y: 108, w: 104, h: 87 },
];

const SUBJECT_LAYOUT: UnitLayout = { x: 118, y: 108, w: 100, h: 87 };

const NEIGHBOR_PLOTS: NeighborPlot[] = [
  {
    id: 'n1',
    code: '04814',
    status: 'avail',
    use: 'Residential Plot',
    distance: '42m NW',
    frontage: '15m',
  },
  {
    id: 'n2',
    code: '04818',
    status: 'sold',
    use: 'Residential Plot',
    distance: '18m N',
    frontage: '14m',
  },
  {
    id: 'n3',
    code: '04822',
    status: 'resv',
    use: 'Commercial Plot',
    distance: '46m NE',
    frontage: '18m',
  },
  {
    id: 'n4',
    code: '04826',
    status: 'avail',
    use: 'Residential Plot',
    distance: '15m W',
    frontage: '14m',
  },
  {
    id: 'n5',
    code: '04833',
    status: 'sold',
    use: 'Residential Plot',
    distance: '16m E',
    frontage: '15m',
  },
];

@Component({
  selector: 'app-home',
  imports: [RouterLink, AsyncPipe, MatIcon],
  templateUrl: './home.html',
  styleUrl: './home.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Home implements AfterViewInit, OnDestroy {
  private el: ElementRef<HTMLElement> = inject(ElementRef);
  private observers: IntersectionObserver[] = [];

  st = inject(SettingsService);

  readonly statusMeta = STATUS_META;
  readonly neighborPlots = NEIGHBOR_PLOTS;
  readonly neighborLayout = NEIGHBOR_LAYOUT;
  readonly subjectLayout = SUBJECT_LAYOUT;

  showNeighborhood = signal(false);
  selectedNeighbor = signal<NeighborPlot | null>(null);

  /** The units on the market, live from REMIS: what the office has published. */
  readonly units = inject(PublishedUnitsService);
  private readonly router = inject(Router);
  private readonly auth = inject(AuthService);

  constructor() {
    void this.units.load();
  }

  /** Building, then floor: "Mwongozo Block C · Level 2". */
  placeOf(unit: PublicUnit): string {
    return [unit.building, unit.floor].filter(Boolean).join(' · ');
  }

  /** The cheapest fee set on the unit, or that the price is on request. */
  priceOf(unit: PublicUnit): string {
    const cheapest = unit.fees?.find((fee) => fee.amount != null);
    if (!cheapest) return 'On request';
    const amount = 'TZS ' + Number(cheapest.amount).toLocaleString('en-US');
    return (unit.fees?.length ?? 0) > 1 ? `From ${amount}` : amount;
  }

  listedOn(when: string): string {
    return dateText(when, 'mediumDate');
  }

  /**
   * Apply for the unit. An applicant who is signed in goes straight to the
   * application with the unit chosen; anyone else signs in (or registers) first,
   * and the unit is kept until they are in.
   */
  apply(unit: PublicUnit): void {
    rememberUnitToApplyFor(unit.uid);
    if (this.auth.userType() === 'external') {
      void this.router.navigate(['/portal/applications'], { queryParams: { unit: unit.uid } });
    } else {
      void this.router.navigateByUrl('/auth/login');
    }
  }

  openNeighborhood(): void {
    this.showNeighborhood.set(true);
    queueMicrotask(() => {
      this.el.nativeElement
        .querySelector('#nbhdPanel')
        ?.scrollIntoView({
          behavior: this.prefersReducedMotion() ? 'auto' : 'smooth',
          block: 'nearest',
        });
    });
  }

  closeNeighborhood(): void {
    this.showNeighborhood.set(false);
    this.selectedNeighbor.set(null);
  }

  onDeedKey(event: KeyboardEvent): void {
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      this.openNeighborhood();
    }
  }

  selectNeighborPlot(plot: NeighborPlot): void {
    this.selectedNeighbor.set(plot);
  }

  onNeighborKey(event: KeyboardEvent, plot: NeighborPlot): void {
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      this.selectNeighborPlot(plot);
    }
  }

  toggleTheme(): void {
    const theme = this.st.settings$.value.theme === 'dark' ? 'light' : 'dark';
    this.st.setSettings({ theme });
  }

  private prefersReducedMotion(): boolean {
    return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  }

  ngAfterViewInit(): void {
    const root = this.el.nativeElement;
    const rm = this.prefersReducedMotion();

    const revealIo = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) {
            entry.target.classList.add('in');
            revealIo.unobserve(entry.target);
          }
        });
      },
      { threshold: 0.12 },
    );
    root.querySelectorAll('.reveal').forEach((elx) => revealIo.observe(elx));
    this.observers.push(revealIo);

    const seal = root.querySelector('#seal');
    if (rm) {
      seal?.classList.add('stamped');
    } else {
      const parcel = root.querySelector<SVGSVGElement>('#parcel');
      if (parcel) {
        parcel.querySelectorAll('polygon').forEach((p) => {
          const len = this.geometryLength(p, 700);
          (p as unknown as SVGElement).style.setProperty('--len', String(len));
        });
        setTimeout(() => parcel.classList.add('go'), 350);
      }
      setTimeout(() => seal?.classList.add('stamped'), 1650);
    }

    const setLen = (elx: Element) => {
      elx.querySelectorAll('rect, path, line').forEach((s) => {
        const len = this.geometryLength(s, 500);
        (s as unknown as SVGElement).style.setProperty('--l', String(len));
      });
    };
    const drawIo = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) {
            if (!rm) setLen(entry.target);
            entry.target.classList.add('go');
            drawIo.unobserve(entry.target);
          }
        });
      },
      { threshold: 0.35 },
    );
    ['bldg', 'plan'].forEach((id) => {
      const elx = root.querySelector('#' + id);
      if (elx) drawIo.observe(elx);
    });
    this.observers.push(drawIo);

    const ledger = root.querySelector('#ledger');
    const ledgerIo = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) {
            entry.target.querySelectorAll('.ledger-row').forEach((r, i) => {
              (r as HTMLElement).style.animationDelay = i * 0.14 + 's';
              r.classList.add('in');
            });
            ledgerIo.unobserve(entry.target);
          }
        });
      },
      { threshold: 0.3 },
    );
    if (ledger) ledgerIo.observe(ledger);
    this.observers.push(ledgerIo);

    const countIo = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          const target = entry.target as HTMLElement;
          if (!entry.isIntersecting) return;
          const to = Number(target.dataset['to']);
          if (rm) {
            target.textContent = String(to);
            countIo.unobserve(target);
            return;
          }
          let cur = 0;
          const step = Math.max(1, Math.round(to / 40));
          const timer = setInterval(() => {
            cur += step;
            if (cur >= to) {
              cur = to;
              clearInterval(timer);
            }
            target.textContent = String(cur);
          }, 26);
          countIo.unobserve(target);
        });
      },
      { threshold: 0.6 },
    );
    root.querySelectorAll('.count').forEach((c) => countIo.observe(c));
    this.observers.push(countIo);
  }

  private geometryLength(node: Element, fallback: number): number {
    try {
      const geom = node as unknown as { getTotalLength?: () => number };
      return typeof geom.getTotalLength === 'function' ? geom.getTotalLength() : fallback;
    } catch {
      return fallback;
    }
  }

  ngOnDestroy(): void {
    this.observers.forEach((o) => o.disconnect());
  }
}

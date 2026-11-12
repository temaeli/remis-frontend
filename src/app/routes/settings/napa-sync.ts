import { ChangeDetectionStrategy, Component, inject, OnDestroy, OnInit, signal } from '@angular/core';
import { DatePipe } from '@angular/common';
import { toObservable } from '@angular/core/rxjs-interop';
import { MatDialogRef } from '@angular/material/dialog';
import { gql } from '@apollo/client/core';

import { FetchService } from '@shared/fetch/fetch.service';
import { ActionButton } from '@shared/components/action-buttons/action-buttons.inteface';
import { ActionButtonsComponent } from '@shared/components/action-buttons/action-buttons.component';
import { BaseComponent } from '@shared/components/base-componet/base-component';
import { DataGridComponent } from '@shared/components/data-grid/data-grid.component';
import { GridParameter } from '@shared/components/data-grid/data-grid.interfaces';

/**
 * Sync from NAPA: copies regions down to streets from the NAPA public address
 * API into our location tables (backend `syncLocationsFromNapa`). Ported from
 * NEMC.
 *
 * The sync runs on the server, in the background, for several minutes, so this
 * popup only starts it and then reads `napaLocationSyncStatus` every few seconds
 * until it finishes. Closing the popup does not stop the sync.
 */

export const NAPA_SYNC_PERMISSIONS = ['ROLE_SYNC_NAPA_LOCATIONS'];

const STATUS_FIELDS = `
  running
  startedAt
  finishedAt
  message
  failedCalls
  errorCount
  errors
  levels { level created matched updated skipped }
`;

const NAPA_SYNC_STATUS = gql`
  query napaLocationSyncStatus {
    napaLocationSyncStatus {
      status
      message
      data { ${STATUS_FIELDS} }
    }
  }
`;

const SYNC_FROM_NAPA = gql`
  mutation syncLocationsFromNapa {
    syncLocationsFromNapa {
      status
      message
      data { ${STATUS_FIELDS} }
    }
  }
`;

interface LevelCount {
  level: string;
  created: number;
  matched: number;
  updated: number;
  skipped: number;
}

interface NapaSyncStatus {
  running: boolean;
  startedAt?: string;
  finishedAt?: string;
  message: string;
  failedCalls: number;
  errorCount: number;
  errors: string[];
  levels: LevelCount[];
}

/** How often the status is read while a sync runs. */
const POLL_MS = 3000;

@Component({
  selector: 'app-napa-sync',
  imports: [DatePipe, ActionButtonsComponent, DataGridComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <section aria-label="Sync from NAPA" class="flex flex-col gap-3 p-1">
      <div class="flex flex-wrap items-start gap-2 rounded-lg bg-white p-3">
        <div class="flex min-w-0 flex-1 flex-col">
          <h2 class="text-lg font-semibold">Sync locations from NAPA</h2>
          <p class="text-sm text-gray-700">
            Adds the regions, districts, councils, wards and streets NAPA lists and we do not
            have, and fills in NAPA postcodes. Nothing is deleted. A full run takes several
            minutes; closing this window does not stop it.
          </p>
        </div>
        <action-buttons [actionButtons]="buttons" class="flex flex-wrap gap-2" />
      </div>

      <div class="rounded-lg bg-white p-3" aria-live="polite">
        <p class="font-medium">
          @if (status()?.running) {
            <span class="me-2 rounded-full bg-primary px-2 py-0.5 text-xs text-white">Running</span>
          }
          {{ status()?.message ?? 'Reading the status…' }}
        </p>
        @if (status()?.startedAt) {
          <p class="text-sm text-gray-600">
            Started {{ status()?.startedAt | date: 'd MMM y, HH:mm:ss' }}
            @if (status()?.finishedAt) {
              · finished {{ status()?.finishedAt | date: 'd MMM y, HH:mm:ss' }}
            }
          </p>
        }
      </div>

      @if (status()?.levels?.length) {
        <data-grid theme="simple" [gridParameter]="countsGrid" />
      }

      @if (status()?.errorCount) {
        <div class="rounded-lg bg-white p-3">
          <h3 class="mb-1 text-xs font-semibold uppercase text-danger">
            Errors · {{ status()?.errorCount }}
            @if (status()?.failedCalls) {
              ({{ status()?.failedCalls }} NAPA calls failed)
            }
          </h3>
          <ul class="list-disc ps-5 text-sm">
            @for (e of status()?.errors ?? []; track $index) {
              <li class="break-words">{{ e }}</li>
            }
          </ul>
        </div>
      }
    </section>
  `,
})
export class NapaSyncComponent implements OnInit, OnDestroy {
  private readonly fs = inject(FetchService);
  private readonly dialogRef = inject(MatDialogRef<NapaSyncComponent>, { optional: true });

  protected readonly status = signal<NapaSyncStatus | undefined>(undefined);
  /** The per-level counts, as the grid takes them. */
  private readonly levels = signal<LevelCount[]>([]);
  private timer?: ReturnType<typeof setTimeout>;

  protected readonly buttons: ActionButton[] = [
    {
      icon: 'download',
      label: 'Start sync',
      permissions: NAPA_SYNC_PERMISSIONS,
      disabledFunction: () => !!this.status()?.running,
      confirmMessage:
        'Copy locations from NAPA into the system now? Rows NAPA has and we do not are added; nothing is deleted.',
      click: () => void this.start(),
    },
    ...(this.dialogRef
      ? [{ icon: 'close', label: 'Close', click: () => this.dialogRef?.close() } as ActionButton]
      : []),
  ];

  protected readonly countsGrid: GridParameter = {
    gridData: toObservable(this.levels),
    keyColumns: [
      { field: 'level', header: 'Level', valueFn: (row) => capitalise(row?.level) },
      { field: 'created', header: 'Added' },
      { field: 'matched', header: 'Already there' },
      { field: 'updated', header: 'Postcode updated' },
      { field: 'skipped', header: 'Skipped' },
    ],
    showToolbar: false,
    showPaginator: false,
  };

  ngOnInit(): void {
    void this.refresh();
  }

  ngOnDestroy(): void {
    clearTimeout(this.timer);
  }

  private async start(): Promise<void> {
    const res = await this.fs.fetch({
      mutation: SYNC_FROM_NAPA,
      mapData: false,
      notifyError: true,
      notifySuccess: true,
    });
    if (res?.data) this.show(res.data);
    void this.refresh();
  }

  private async refresh(): Promise<void> {
    clearTimeout(this.timer);
    const data: NapaSyncStatus | undefined = await this.fs.fetch({
      query: NAPA_SYNC_STATUS,
      showLoading: false,
      fetchPolicy: 'network-only',
    });
    if (data) this.show(data);
    if (data?.running) this.timer = setTimeout(() => void this.refresh(), POLL_MS);
  }

  private show(data: NapaSyncStatus): void {
    this.status.set(data);
    this.levels.set(data.levels ?? []);
  }
}

function capitalise(text?: string): string {
  return text ? text.charAt(0).toUpperCase() + text.slice(1) : '';
}

/** Opens the sync popup. */
export function openNapaSync(comp: BaseComponent): void {
  comp.vs?.openModal(NapaSyncComponent, undefined, '760px', '90vh', { maxWidth: '95vw' });
}

/** The "Sync from NAPA" button on the Regions list. */
export function napaSyncBtn(comp: BaseComponent): ActionButton {
  return {
    icon: 'download',
    label: 'Sync from NAPA',
    toolTip: 'Copy regions to streets from the NAPA address system',
    click: () => openNapaSync(comp),
    permissions: NAPA_SYNC_PERMISSIONS,
  };
}

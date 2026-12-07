import { CommonModule } from '@angular/common';
import { ChangeDetectionStrategy, Component, OnInit, input, signal } from '@angular/core';
import { gql } from '@apollo/client/core';
import { Subject } from 'rxjs';

import { ActionButton } from '@shared/components/action-buttons/action-buttons.inteface';
import { ActionButtonsComponent } from '@shared/components/action-buttons/action-buttons.component';
import { FieldType, Option } from '@shared/components/generic-form/field.interface';
import { FormComponent } from '@shared/components/generic-form/form.component';
import { FormParameters } from '@shared/components/generic-form/form.interface';
import { VALIDATOR_REQUIRED } from '@shared/components/generic-form/form-constants';
import { BaseComponent } from '@shared/components/base-componet/base-component';
import { LookupModule, openLookupForm } from '@shared/lookup';
import { FLOOR } from '@routes/settings/project-setting-lookups';
import { UNIT } from '@routes/settings/unit-setting-lookups';
import {
  ALL_ASSETS_FOR_LINK,
  ASSETS_OF_PROJECT,
  ATTACH_ASSET_TO_PROJECT,
  projectAsset$,
} from './project-asset';

const FLOORS_BY_ASSET = gql`
  query floorsByAsset($assetUid: String) {
    floorsByAsset(assetUid: $assetUid) {
      id
      assignedNumber
      name
      area
      latitude
      longitude
      isBaseFloor
    }
  }
`;

const UNITS_BY_FLOOR = gql`
  query unitsByFloor($floorUid: String) {
    unitsByFloor(floorUid: $floorUid) {
      id
      assignedNumber
      name
      unitType
      description
      latitude
      longitude
      area
      netArea
      grossArea
    }
  }
`;

interface PropertyUnit {
  id: string;
  name: string;
  assignedNumber?: string;
  unitType?: string;
  description?: string;
  latitude?: number;
  longitude?: number;
  area?: number;
  netArea?: number;
  grossArea?: number;
}

interface PropertyFloor {
  id: string;
  name: string;
  assignedNumber?: string;
  area?: number;
  latitude?: number;
  longitude?: number;
  isBaseFloor?: boolean;
  units: PropertyUnit[];
}

interface PropertyAsset {
  id: string;
  name: string;
  assignedNumber?: string;
  floors: PropertyFloor[];
}

@Component({
  selector: 'app-project-units-panel',
  standalone: true,
  imports: [CommonModule, ActionButtonsComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <section class="flex min-h-[50vh] flex-col gap-4 p-1">
      <header class="flex flex-wrap items-start justify-between gap-3 border-b border-gray-200 pb-3">
        <div>
          <h2 class="text-xl font-semibold text-primary">Units</h2>
          <p class="text-sm text-gray-600">
            {{ projectName() || 'Project' }} · units on this project's linked assets
          </p>
        </div>
        <action-buttons [actionButtons]="headerButtons" class="flex flex-wrap gap-2" />
      </header>

      @if (loading()) {
        <p class="text-sm text-gray-600">Loading linked assets, floors, and units…</p>
      }
      @if (error()) {
        <p role="alert" class="rounded-lg bg-red-50 p-3 text-sm text-red-700">{{ error() }}</p>
      }

      <div class="min-h-0 flex-1 space-y-3 overflow-y-auto pe-1">
        @if (!loading() && !assets().length) {
          <div class="rounded-lg border border-dashed border-gray-300 p-6 text-center">
            <p class="font-medium">No assets are linked to this project yet.</p>
            <p class="mt-1 text-sm text-gray-600">Link an existing asset to start its floor and unit setup.</p>
          </div>
        }

        @for (asset of assets(); track asset.id) {
          <section class="rounded-xl border border-gray-200 bg-white p-4">
            <header class="flex flex-wrap items-center justify-between gap-3">
              <div>
                <p class="text-xs uppercase tracking-wide text-gray-500">
                  Asset {{ asset.assignedNumber || '' }}
                </p>
                <h3 class="text-lg font-semibold">{{ asset.name }}</h3>
              </div>
              <action-buttons [actionButtons]="floorActions(asset)" class="flex flex-wrap gap-2" />
            </header>

            @if (!asset.floors.length) {
              <p class="mt-3 text-sm text-gray-600">No floors recorded for this asset.</p>
            }

            @for (floor of asset.floors; track floor.id) {
              <article class="ms-2 mt-3 rounded-lg border-s-4 border-primary/30 bg-gray-50 p-3">
                <header class="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h4 class="font-medium text-gray-900">{{ floor.name }}</h4>
                    <p class="text-sm text-gray-600">
                      {{ floor.isBaseFloor ? 'Base floor' : 'Floor' }} · Area {{ floor.area }}
                    </p>
                  </div>
                  <action-buttons [actionButtons]="floorUnitActions(floor)" class="flex flex-wrap gap-2" />
                </header>

                @if (!floor.units.length) {
                  <p class="mt-2 text-sm text-gray-600">No units recorded on this floor.</p>
                }

                @for (unit of floor.units; track unit.id) {
                  <div class="mt-2 flex flex-wrap items-center justify-between gap-2 border-t border-gray-200 pt-2 text-sm">
                    <div>
                      <span class="font-medium text-gray-900">{{ unit.name }}</span>
                      <span class="ms-2 text-gray-600">
                        {{ unit.unitType || 'Unit' }} · Net area {{ unit.netArea }} · Gross area {{ unit.grossArea }}
                      </span>
                    </div>
                    <action-buttons [actionButtons]="unitRecordActions(floor, unit)" class="flex flex-wrap gap-2" />
                  </div>
                }
              </article>
            }
          </section>
        }
      </div>
    </section>
  `,
})
export class ProjectUnitsPanel extends BaseComponent implements OnInit {
  readonly projectUid = input<string>('');
  readonly projectName = input<string | undefined>();

  readonly assets = signal<PropertyAsset[]>([]);
  readonly loading = signal(false);
  readonly error = signal('');
  private loadVersion = 0;

  readonly headerButtons: ActionButton[] = [
    {
      icon: 'add',
      label: 'Link Asset',
      class: 'btn-add-primary',
      click: () => void this.linkAsset(),
      permissions: ['ROLE_CREATE_PROJECT_ASSET', 'ROLE_UPDATE_PROJECT_ASSET'],
    },
  ];

  ngOnInit(): void {
    this.subs.add(projectAsset$.subscribe(() => void this.load()));
    this.subs.add(FLOOR.changed$.subscribe(() => void this.load()));
    this.subs.add(UNIT.changed$.subscribe(() => void this.load()));
    void this.load();
  }

  floorActions(asset: PropertyAsset): ActionButton[] {
    return [
      {
        icon: 'add',
        label: 'Add Floor',
        class: 'btn-add-primary',
        click: () => this.addFloor(asset),
        permissions: FLOOR.upsertPermissions,
      },
    ];
  }

  floorUnitActions(floor: PropertyFloor): ActionButton[] {
    return [
      {
        icon: 'add',
        label: 'Add Unit',
        class: 'btn-add-primary',
        click: () => this.addUnit(floor),
        permissions: UNIT.upsertPermissions,
      },
    ];
  }

  unitRecordActions(floor: PropertyFloor, unit: PropertyUnit): ActionButton[] {
    return [
      {
        icon: 'edit',
        label: 'Edit Unit',
        click: () => this.editUnit(floor, unit),
        permissions: UNIT.upsertPermissions,
      },
      {
        icon: 'open_in_new',
        label: 'Manage Unit',
        toolTip: 'Open this unit’s operational details',
        click: () => this.router.navigate(['/unit-management', UNIT.slug, unit.id]),
        permissions: ['ROLE_VIEW_ALL_UNIT', 'ROLE_VIEW_UNIT'],
      },
    ];
  }
  private async load(): Promise<void> {
    const requestVersion = ++this.loadVersion;
    this.loading.set(true);
    this.error.set('');

    try {
      const links = await this.fs.fetch({
        query: ASSETS_OF_PROJECT,
        variables: { projectUid: this.projectUid() },
        showLoading: false,
        fetchPolicy: 'network-only',
      });
      const linkedAssets = (Array.isArray(links) ? links : [])
        .map((link: any) => link?.asset)
        .filter((asset: any) => !!asset?.id);

      const propertyAssets = await Promise.all(
        linkedAssets.map(async (asset: any) => {
          const floors = await this.fs.fetch({
            query: FLOORS_BY_ASSET,
            variables: { assetUid: asset.id },
            showLoading: false,
            fetchPolicy: 'network-only',
          });
          const propertyFloors = await Promise.all(
            (Array.isArray(floors) ? floors : []).map(async (floor: any) => {
              const units = await this.fs.fetch({
                query: UNITS_BY_FLOOR,
                variables: { floorUid: floor.id },
                showLoading: false,
                fetchPolicy: 'network-only',
              });
              return { ...floor, units: Array.isArray(units) ? units : [] };
            }),
          );
          return { ...asset, floors: propertyFloors };
        }),
      );

      if (requestVersion === this.loadVersion) this.assets.set(propertyAssets);
    } catch {
      if (requestVersion === this.loadVersion) {
        this.error.set('Project units could not be loaded. Check your access and try again.');
      }
    } finally {
      if (requestVersion === this.loadVersion) this.loading.set(false);
    }
  }

  private async linkAsset(): Promise<void> {
    const allAssets = await this.fs.fetch({
      query: ALL_ASSETS_FOR_LINK,
      showLoading: false,
      fetchPolicy: 'network-only',
    });
    const linkedIds = new Set(this.assets().map((asset) => asset.id));
    const options: Option[] = (Array.isArray(allAssets) ? allAssets : [])
      .filter((asset: any) => !!asset?.id && !linkedIds.has(asset.id))
      .map((asset: any) => ({ value: asset.id, label: asset.name }));

    if (!options.length) {
      this.notify.info('There are no unlinked assets available for this project.');
      return;
    }

    const close$ = new Subject<void>();
    const formParameter: FormParameters = {
      title: 'Link Asset',
      model: {},
      closeAction$: close$,
      fields: [
        {
          key: 'assetUid',
          label: 'Asset',
          type: FieldType.select,
          options,
          validations: [VALIDATOR_REQUIRED],
          class: 'col-span-full',
        },
      ],
      onSubmit: async (value: Record<string, unknown>) => {
        await this.fs.fetch({
          mutation: ATTACH_ASSET_TO_PROJECT,
          variables: {
            input: {
              projectUid: this.projectUid(),
              assetUid: value['assetUid'],
            },
          },
          notify: true,
          successFn: (response) => {
            projectAsset$.next(response?.data);
            close$.next();
          },
        });
      },
    };
    this.vs.openModal(FormComponent, formParameter, '45%');
  }

  private addFloor(asset: PropertyAsset): void {
    openLookupForm(this, withFixedOption(FLOOR, 'assetUid', asset), { assetUid: asset.id });
  }

  private addUnit(floor: PropertyFloor): void {
    openLookupForm(this, withFixedOption(UNIT, 'floorUid', floor), {
      floorUid: floor.id,
      latitude: floor.latitude,
      longitude: floor.longitude,
    });
  }

  private editUnit(floor: PropertyFloor, unit: PropertyUnit): void {
    openLookupForm(this, withFixedOption(UNIT, 'floorUid', floor), {
      ...unit,
      floorUid: floor.id,
    });
  }
}

function withFixedOption(
  lookup: LookupModule,
  fieldKey: string,
  parent: { id: string; name: string },
): LookupModule {
  return {
    ...lookup,
    extraFields: (lookup.extraFields ?? []).map((field) =>
      field.key === fieldKey
        ? {
            ...field,
            options: [{ value: parent.id, label: parent.name }],
            optionsVariables: undefined,
          }
        : field,
    ),
  };
}

import {
  ChangeDetectionStrategy,
  Component,
  effect,
  inject,
  input,
  output,
  signal,
} from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatSelectModule } from '@angular/material/select';
import { FetchService } from '@shared/fetch/fetch.service';
import {
  LocationLevel,
  LocationOption,
  MY_PROFILE_LOCATIONS,
  MyProfileDetails,
  SAVE_MY_CONTACT_DETAILS,
} from '../profile.graphql';

/** The street pickers, top down. Each narrows the one below it. */
const LEVELS: LocationLevel[] = ['REGION', 'DISTRICT', 'COUNCIL', 'WARD', 'STREET'];

type LevelKey = 'region' | 'district' | 'council' | 'ward' | 'street';

const KEY_OF: Record<LocationLevel, LevelKey | 'country'> = {
  COUNTRY: 'country',
  REGION: 'region',
  DISTRICT: 'district',
  COUNCIL: 'council',
  WARD: 'ward',
  STREET: 'street',
};

/**
 * Contact Information: mobile number, postal and physical address, and where
 * the person lives — a street for a Tanzanian (picked region → district →
 * council → ward → street), a country for a foreigner.
 *
 * The email is shown but not edited: it is also the login's email.
 */
@Component({
  selector: 'app-profile-contact',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [ReactiveFormsModule, MatFormFieldModule, MatInputModule, MatSelectModule, MatButtonModule],
  template: `
    <form [formGroup]="form" (ngSubmit)="save()" class="grid grid-cols-1 md:grid-cols-3 gap-x-4 gap-y-1">
      <mat-form-field appearance="outline">
        <mat-label>Email</mat-label>
        <input matInput [value]="profile()?.email ?? ''" readonly />
        <mat-hint>Your sign-in email. It cannot be changed here.</mat-hint>
      </mat-form-field>

      <mat-form-field appearance="outline">
        <mat-label>Mobile Number</mat-label>
        <input matInput formControlName="mobileNumber" inputmode="tel" />
        <mat-hint>{{ isLocal() ? 'e.g. 0754000000 or 255754000000' : 'With the country code' }}</mat-hint>
        @if (form.controls.mobileNumber.hasError('required')) {
          <mat-error>Mobile number is required</mat-error>
        }
      </mat-form-field>

      <mat-form-field appearance="outline">
        <mat-label>Postal Address</mat-label>
        <input matInput formControlName="postalAddress" maxlength="100" />
        <mat-hint>e.g. P.O. Box 1234, Dodoma</mat-hint>
        @if (form.controls.postalAddress.hasError('required')) {
          <mat-error>Postal address is required</mat-error>
        }
      </mat-form-field>

      <mat-form-field appearance="outline" class="md:col-span-3">
        <mat-label>Physical Address</mat-label>
        <textarea matInput formControlName="physicalAddress" rows="2"></textarea>
        @if (form.controls.physicalAddress.hasError('required')) {
          <mat-error>Physical address is required</mat-error>
        }
      </mat-form-field>

      @if (isLocal()) {
        <p class="md:col-span-3 m-0 mt-2 mb-1 text-xs font-semibold uppercase tracking-widest text-gray-500">
          Where you live
        </p>
        @for (level of levels; track level) {
          <mat-form-field appearance="outline">
            <mat-label>{{ labelOf(level) }}</mat-label>
            <mat-select
              [formControlName]="keyOf(level)"
              (selectionChange)="chosen(level, $event.value)"
            >
              @for (option of options()[level] ?? []; track option.uid) {
                <mat-option [value]="option.uid">{{ option.name }}</mat-option>
              }
            </mat-select>
          </mat-form-field>
        }
      } @else {
        <mat-form-field appearance="outline">
          <mat-label>Country</mat-label>
          <mat-select formControlName="country">
            @for (option of options()['COUNTRY'] ?? []; track option.uid) {
              <mat-option [value]="option.uid">{{ option.name }}</mat-option>
            }
          </mat-select>
        </mat-form-field>
      }

      <div class="md:col-span-3 flex justify-end mt-2">
        <button mat-flat-button color="primary" type="submit" [disabled]="saving()">
          {{ saving() ? 'Saving…' : 'Save Contact Information' }}
        </button>
      </div>
    </form>
  `,
})
export class ProfileContact {
  private readonly fs = inject(FetchService);
  private readonly fb = inject(FormBuilder);

  readonly profile = input<MyProfileDetails | null>(null);
  readonly saved = output<MyProfileDetails>();

  readonly levels = LEVELS;
  readonly saving = signal(false);
  readonly isLocal = signal(true);
  readonly options = signal<Partial<Record<LocationLevel, LocationOption[]>>>({});

  readonly form = this.fb.nonNullable.group({
    mobileNumber: ['', Validators.required],
    postalAddress: ['', [Validators.required, Validators.maxLength(100)]],
    physicalAddress: ['', Validators.required],
    country: [''],
    region: [''],
    district: [''],
    council: [''],
    ward: [''],
    street: [''],
  });

  constructor() {
    // Refill the form, and the pickers under what is on file, whenever the
    // profile is (re)loaded or saved by another tab.
    effect(() => {
      const p = this.profile();
      this.isLocal.set(p?.local !== false);
      this.form.reset({
        mobileNumber: p?.mobileNumber ?? '',
        postalAddress: p?.postalAddress ?? '',
        physicalAddress: p?.physicalAddress ?? '',
        country: p?.countryUid ?? '',
        region: p?.regionUid ?? '',
        district: p?.districtUid ?? '',
        council: p?.councilUid ?? '',
        ward: p?.wardUid ?? '',
        street: p?.streetUid ?? '',
      });
      void this.loadPickers(p);
    });
  }

  labelOf(level: LocationLevel): string {
    return level.charAt(0) + level.slice(1).toLowerCase();
  }

  keyOf(level: LocationLevel): LevelKey {
    return KEY_OF[level] as LevelKey;
  }

  /** A choice at one level clears everything below it and loads the next level's options. */
  async chosen(level: LocationLevel, uid: string): Promise<void> {
    const index = LEVELS.indexOf(level);
    const below = LEVELS.slice(index + 1);
    below.forEach((l) => this.form.controls[this.keyOf(l)].setValue(''));
    this.options.update((all) => {
      const next = { ...all };
      below.forEach((l) => (next[l] = []));
      return next;
    });
    if (below.length) await this.load(below[0], uid);
  }

  async save(): Promise<void> {
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      return;
    }
    const value = this.form.getRawValue();
    this.saving.set(true);
    try {
      const result: MyProfileDetails | undefined = await this.fs.fetch({
        mutation: SAVE_MY_CONTACT_DETAILS,
        variables: {
          input: {
            mobileNumber: value.mobileNumber,
            postalAddress: value.postalAddress,
            physicalAddress: value.physicalAddress,
            countryUid: this.isLocal() ? null : value.country || null,
            streetUid: this.isLocal() ? value.street || null : null,
          },
        },
        notify: true,
      });
      if (result) this.saved.emit(result);
    } finally {
      this.saving.set(false);
    }
  }

  private async loadPickers(p: MyProfileDetails | null): Promise<void> {
    if (p?.local === false) {
      await this.load('COUNTRY');
      return;
    }
    // Each list needs only the parent already on the profile, not the list
    // above it, so they load together rather than one after another.
    await Promise.all([
      this.load('REGION'),
      p?.regionUid ? this.load('DISTRICT', p.regionUid) : null,
      p?.districtUid ? this.load('COUNCIL', p.districtUid) : null,
      p?.councilUid ? this.load('WARD', p.councilUid) : null,
      p?.wardUid ? this.load('STREET', p.wardUid) : null,
    ]);
  }

  private async load(level: LocationLevel, parentUid?: string): Promise<void> {
    const list = await this.fs.fetch({
      query: MY_PROFILE_LOCATIONS,
      variables: { level, parentUid: parentUid ?? null },
      list: true,
      showLoading: false,
    });
    this.options.update((all) => ({ ...all, [level]: Array.isArray(list) ? list : [] }));
  }
}

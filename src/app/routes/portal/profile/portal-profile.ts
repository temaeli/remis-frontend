import { ChangeDetectionStrategy, Component, OnInit, computed, signal } from '@angular/core';
import { MatIconModule } from '@angular/material/icon';
import { MatTabsModule } from '@angular/material/tabs';
import { PageHeaderComponent } from '@shared/components/page-header/page-header.component';
import { BaseComponent } from '@shared/components/base-componet/base-component';
import {
  MY_PROFILE_COMPLETENESS,
  MY_PROFILE_DETAILS,
  MyProfileDetails,
  ProfileCompleteness,
} from './profile.graphql';
import { rememberProfileStatus } from './profile-complete.guard';
import { ProfilePersonal } from './tabs/profile-personal';
import { ProfileContact } from './tabs/profile-contact';
import { ProfileTin } from './tabs/profile-tin';
import { ProfileAttachments } from './tabs/profile-attachments';
import { ProfileBusiness } from './tabs/profile-business';
import { ProfileDeclaration } from './tabs/profile-declaration';
import { peekUnitToApplyFor } from '@routes/home/published-units';

/**
 * The external user's profile: who they are, how to reach them, their TIN,
 * their documents, the organisations they act for, and the declarations they
 * accept. Each tab saves on its own, as a numbered step: saving a step moves on
 * to the next, and once the profile is complete it leads on to applying.
 *
 * Until the profile is complete the other portal pages bring them back here
 * (profileCompleteGuard), and the banner says what is still missing.
 */
@Component({
  selector: 'app-portal-profile',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    PageHeaderComponent,
    MatIconModule,
    MatTabsModule,
    ProfilePersonal,
    ProfileContact,
    ProfileTin,
    ProfileAttachments,
    ProfileBusiness,
    ProfileDeclaration,
  ],
  template: `
    <!-- Scrolls as a whole: a tab taller than the screen (Contact Information) must not be cut off. -->
    <div class="size-full flex-1 flex flex-col gap-4 overflow-y-auto pb-4">
      <page-header [title]="title" [subtitle]="subtitle" />

      @if (loading()) {
        <p class="rounded-lg bg-white p-6 text-sm text-gray-600">Loading your profile…</p>
      } @else if (!details()) {
        <p class="rounded-lg bg-white p-6 text-sm text-gray-600">
          Your login has no person record, so there is no profile to show. Contact us to have one created.
        </p>
      } @else {
        <!-- Header card -->
        <div class="shrink-0 rounded-2xl overflow-hidden shadow-sm bg-white">
          <div class="h-16 bg-gradient-to-br from-primary-900 via-primary-700 to-primary-400"></div>
          <div class="px-6 pb-5 flex flex-wrap items-end gap-4">
            <div
              class="-mt-10 w-20 h-20 rounded-full border-4 border-white bg-primary text-white flex items-center justify-center text-2xl font-bold shadow-md select-none shrink-0"
              aria-hidden="true"
            >
              {{ initials() }}
            </div>
            <div class="flex-1 min-w-0 flex flex-col gap-1">
              <h1 class="m-0 text-xl font-bold text-gray-800 truncate">{{ details()?.fullName || '—' }}</h1>
              <p class="m-0 text-sm text-gray-500">{{ details()?.email }}</p>
              <div class="flex flex-wrap gap-2 mt-1">
                @if (details()?.active !== false) {
                  <span class="px-3 py-1 rounded-full text-xs font-semibold bg-success/10 text-success">Active</span>
                } @else {
                  <span class="px-3 py-1 rounded-full text-xs font-semibold bg-gray-100 text-gray-500">Inactive</span>
                }
                @if (completeness()?.complete) {
                  <span class="px-3 py-1 rounded-full text-xs font-semibold bg-primary-50 text-primary-800">
                    Profile complete
                  </span>
                }
              </div>
            </div>
          </div>
        </div>

        <!-- What is still missing. Until it is all there, the other portal pages bring them back here. -->
        @if (completeness(); as c) {
          @if (c.complete) {
            <!-- Done: the way on, so the profile is not a dead end (SRS gap review 16.7). -->
            <div
              class="shrink-0 flex flex-wrap items-center gap-3 rounded-xl border border-green-200 bg-green-50 px-4 py-3 text-green-900"
              role="status"
            >
              <mat-icon class="shrink-0">check_circle</mat-icon>
              <p class="m-0 flex-1 font-semibold">Your profile is complete. You can now apply.</p>
              <button
                type="button"
                class="px-4 py-2 rounded-lg bg-primary text-white text-sm font-semibold hover:opacity-90"
                (click)="continueToApply()"
              >
                {{ hasUnitToApplyFor ? 'Continue to your application' : 'Go to Applications' }}
              </button>
            </div>
          } @else {
            <div
              class="shrink-0 flex gap-3 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-amber-900"
              role="status"
            >
              <mat-icon class="shrink-0">info_outline</mat-icon>
              <div>
                <p class="m-0 font-semibold">Complete your profile to use the rest of the portal</p>
                <p class="m-0 mt-1 text-sm">Still missing:</p>
                <ul class="m-0 mt-1 pl-5 text-sm">
                  @for (item of c.missing; track item) {
                    <li>{{ item }}</li>
                  }
                </ul>
              </div>
            </div>
          }
        }

        <!-- Tabs: each saves on its own. As tall as its content (shrink-0), so the page scrolls rather than clipping it. -->
        <div class="shrink-0 bg-white rounded-2xl shadow-sm overflow-hidden">
          <!-- Steps in order: saving a step moves on to the next, and Back / Next
               below move between them (SRS gap review 16.7, "Save & next"). -->
          <mat-tab-group
            animationDuration="0ms"
            mat-stretch-tabs="false"
            mat-align-tabs="start"
            [selectedIndex]="step()"
            (selectedIndexChange)="step.set($event)"
          >
            <mat-tab label="1. Personal Details">
              <div class="p-5">
                <app-profile-personal [profile]="details()" (saved)="onSaved($event, 0)" />
              </div>
            </mat-tab>

            <mat-tab label="2. Contact Information">
              <div class="p-5">
                <app-profile-contact [profile]="details()" (saved)="onSaved($event, 1)" />
              </div>
            </mat-tab>

            <mat-tab label="3. TIN">
              <div class="p-5">
                <app-profile-tin [profile]="details()" (saved)="onSaved($event, 2)" />
              </div>
            </mat-tab>

            <mat-tab label="4. Attachments">
              <!-- Rendered only when opened, so the documents load then. -->
              <ng-template matTabContent>
                <div class="p-5">
                  <app-profile-attachments (changed)="loadCompleteness()" />
                </div>
              </ng-template>
            </mat-tab>

            <mat-tab label="5. Business / Entity">
              <ng-template matTabContent>
                <div class="p-5">
                  <app-profile-business />
                </div>
              </ng-template>
            </mat-tab>

            <!-- Last: accepted once everything else is filled in. -->
            <mat-tab label="6. Declaration">
              <ng-template matTabContent>
                <div class="p-5">
                  <app-profile-declaration [blockedBy]="missingBeforeDeclaration()" (changed)="loadCompleteness()" />
                </div>
              </ng-template>
            </mat-tab>
          </mat-tab-group>

          <div class="flex items-center justify-between gap-3 border-t border-gray-100 px-5 py-3">
            <button
              type="button"
              class="px-4 py-2 rounded-lg border border-gray-300 text-sm text-gray-700 disabled:opacity-40"
              [disabled]="step() === 0"
              (click)="step.set(step() - 1)"
            >
              Back
            </button>
            <span class="text-xs text-gray-500">Step {{ step() + 1 }} of {{ stepCount }}</span>
            @if (step() < stepCount - 1) {
              <button
                type="button"
                class="px-4 py-2 rounded-lg bg-primary text-white text-sm font-semibold hover:opacity-90"
                (click)="step.set(step() + 1)"
              >
                Next
              </button>
            } @else {
              <span class="w-[72px]"></span>
            }
          </div>
        </div>
      }
    </div>
  `,
})
export class PortalProfile extends BaseComponent implements OnInit {
  override title = 'My Profile';
  override subtitle = 'Your details, documents and declarations';

  readonly details = signal<MyProfileDetails | null>(null);
  readonly completeness = signal<ProfileCompleteness | null>(null);
  readonly loading = signal(true);

  readonly initials = computed(() => {
    const p = this.details();
    const first = p?.firstName?.[0] ?? '';
    const last = p?.thirdName?.[0] ?? '';
    return (first + last).toUpperCase() || '?';
  });

  /** The missing items the declaration waits for: everything but the declarations themselves. */
  readonly missingBeforeDeclaration = computed(() =>
    (this.completeness()?.missing ?? []).filter((item) => !item.endsWith('(Declaration)')),
  );

  async ngOnInit(): Promise<void> {
    try {
      const details = await this.fs.fetch({ query: MY_PROFILE_DETAILS, fetchPolicy: 'network-only' });
      this.details.set(details ?? null);
      await this.loadCompleteness();
    } finally {
      this.loading.set(false);
    }
  }

  /** The tab shown, 0 to 5: Personal, Contact, TIN, Attachments, Business, Declaration. */
  readonly step = signal(0);
  readonly stepCount = 6;

  /** Whether they came from Apply on a unit on the home page, which is kept until they apply. */
  readonly hasUnitToApplyFor = !!peekUnitToApplyFor();

  /** A step saved: keep what came back, and move on to the next step. */
  onSaved(details: MyProfileDetails, fromStep: number): void {
    this.details.set(details);
    void this.loadCompleteness();
    if (this.step() === fromStep && fromStep < this.stepCount - 1) this.step.set(fromStep + 1);
  }

  /** On to the unit they chose to apply for, or to their applications. */
  continueToApply(): void {
    const unitUid = peekUnitToApplyFor();
    if (unitUid) {
      void this.router.navigate(['/portal/applications'], { queryParams: { unit: unitUid } });
    } else {
      void this.router.navigateByUrl('/portal/applications');
    }
  }

  async loadCompleteness(): Promise<void> {
    const wasIncomplete = this.completeness()?.complete === false;
    const status = await this.fs.fetch({
      query: MY_PROFILE_COMPLETENESS,
      fetchPolicy: 'network-only',
      showLoading: false,
    });
    this.completeness.set(status ?? null);
    // Finished just now, on the way to applying for a unit: carry straight on.
    if (wasIncomplete && status?.complete && this.hasUnitToApplyFor) this.continueToApply();
    // Lets the portal pages skip the check once the profile is complete, and
    // makes them check again as soon as it is not.
    rememberProfileStatus(this.auth, status ?? null);
  }
}

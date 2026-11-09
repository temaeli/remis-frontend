import { ChangeDetectionStrategy, Component, OnInit, inject, input, output, signal } from '@angular/core';
import { DatePipe } from '@angular/common';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { FetchService } from '@shared/fetch/fetch.service';
import { ACCEPT_MY_DECLARATION, MY_DECLARATIONS, MyDeclaration } from '../profile.graphql';

/**
 * Declaration: the active declarations, each accepted on its own
 * (`bio_data_declarations`). The last tab: accepting is refused, here and on
 * the backend, until everything else on the profile is filled in.
 */
@Component({
  selector: 'app-profile-declaration',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [DatePipe, MatButtonModule, MatIconModule],
  template: `
    <div class="flex flex-col gap-4">
      @if (blockedBy().length) {
        <p class="m-0 rounded-lg bg-amber-50 border border-amber-200 px-4 py-3 text-sm text-amber-800">
          Fill in the rest of your profile first. Still missing: {{ blockedBy().join(', ') }}.
        </p>
      }

      @if (loading()) {
        <p class="m-0 text-sm text-gray-500">Loading the declarations…</p>
      } @else if (!rows().length) {
        <p class="m-0 text-sm text-gray-500">There is no declaration to accept.</p>
      } @else {
        @for (row of rows(); track row.uid) {
          <section class="rounded-lg border border-gray-200 p-4 flex flex-col gap-3">
            <h3 class="m-0 text-base font-semibold text-gray-900">{{ row.name }}</h3>
            @if (row.subcategoryName) {
              <p class="m-0 text-xs text-gray-500">{{ row.subcategoryName }}</p>
            }
            <p class="m-0 text-sm text-gray-700 whitespace-pre-line">{{ row.description }}</p>
            <div class="flex items-center justify-end gap-2">
              @if (row.accepted) {
                <span class="inline-flex items-center gap-1 text-sm font-semibold text-success">
                  <mat-icon class="!w-4 !h-4 !text-base">check_circle</mat-icon>
                  Accepted {{ row.acceptedAt | date: 'medium' }}
                </span>
              } @else {
                <button
                  mat-flat-button
                  color="primary"
                  type="button"
                  [disabled]="blockedBy().length > 0 || busy() === row.uid"
                  (click)="accept(row)"
                >
                  I accept
                </button>
              }
            </div>
          </section>
        }
      }
    </div>
  `,
})
export class ProfileDeclaration implements OnInit {
  private readonly fs = inject(FetchService);

  /** What is still missing apart from the declarations; accepting waits for it. */
  readonly blockedBy = input<string[]>([]);
  readonly changed = output<void>();

  readonly rows = signal<MyDeclaration[]>([]);
  readonly loading = signal(true);
  readonly busy = signal<string | null>(null);

  ngOnInit(): void {
    void this.load();
  }

  async accept(row: MyDeclaration): Promise<void> {
    this.busy.set(row.uid);
    try {
      const accepted = await this.fs.fetch({
        mutation: ACCEPT_MY_DECLARATION,
        variables: { declarationUid: row.uid },
        notify: true,
      });
      if (accepted) {
        await this.load();
        this.changed.emit();
      }
    } finally {
      this.busy.set(null);
    }
  }

  private async load(): Promise<void> {
    try {
      const list = await this.fs.fetch({ query: MY_DECLARATIONS, list: true, fetchPolicy: 'network-only' });
      this.rows.set(Array.isArray(list) ? list : []);
    } finally {
      this.loading.set(false);
    }
  }
}

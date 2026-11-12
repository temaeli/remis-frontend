import { ChangeDetectionStrategy, Component, computed, inject, input, output, signal } from '@angular/core';
import { DatePipe } from '@angular/common';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatTooltipModule } from '@angular/material/tooltip';
import { Subject, firstValueFrom } from 'rxjs';
import { AttachmentSourceNameEnum } from '@shared/components/generic-form/attachment/attachment.interface';
import { FieldType, Option } from '@shared/components/generic-form/field.interface';
import { FormComponent } from '@shared/components/generic-form/form.component';
import { FormParameters } from '@shared/components/generic-form/form.interface';
import { VALIDATOR_REQUIRED } from '@shared/components/generic-form/form-constants';
import { getDisplayName } from '@shared/components/view-component/view.helpers';
import { FetchService } from '@shared/fetch/fetch.service';
import { NotificationService } from '@shared/services/notification.service';
import { ViewService } from '@shared/services/view.service';
import {
  ADD_APPLICATION_DOCUMENT,
  ATTACHMENT_TYPES,
  DESK_APPLICATION_DOCUMENT,
  DeskApplication,
  DeskDocument,
  REMOVE_APPLICATION_DOCUMENT,
} from './application-desk.shared';

/** The browser type for the extension the store records. */
const MIME: Record<string, string> = {
  pdf: 'application/pdf',
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  gif: 'image/gif',
  txt: 'text/plain',
};

/**
 * The documents on an application, in the system's document design: an Add
 * Document form with the shared upload field (the file goes to the attachment
 * store as soon as it is chosen, as on the profile), and a list to view them.
 *
 * Staff holding a role on the step the application waits at add the step's
 * documents; they are filed against the action taken there, and the case does
 * not move on until every required one is in. The applicant's own documents —
 * their profile, a NIDA say — count, are listed here, and are not asked for again.
 */
@Component({
  selector: 'app-desk-application-documents',
  imports: [DatePipe, MatButtonModule, MatIconModule, MatTooltipModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <section class="rounded-lg bg-white p-5 flex flex-col gap-4" aria-labelledby="documents-heading">
      <div class="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 id="documents-heading" class="m-0 text-xs font-semibold text-gray-500 uppercase tracking-widest">
            Documents
          </h2>
          <p class="m-0 mt-1 text-sm text-gray-600">
            Documents the applicant holds on their profile are used as they are and not asked for again.
          </p>
        </div>
        @if (canUpload()) {
          <button mat-flat-button color="primary" type="button" [disabled]="busy()" (click)="openAdd()">
            <mat-icon>upload</mat-icon> Add Document
          </button>
        }
      </div>

      @if (desk().requiredDocuments.length && !desk().finished) {
        <div>
          <p class="m-0 mb-2 text-sm text-gray-700">Step {{ desk().currentStep?.name }} requires:</p>
          <ul class="m-0 p-0 list-none flex flex-wrap gap-2" aria-label="Documents this step requires">
            @for (type of desk().requiredDocuments; track type) {
              <li
                class="flex items-center gap-1 rounded-full px-3 py-1 text-xs font-semibold"
                [class]="isMissing(type) ? 'bg-amber-100 text-amber-800' : 'bg-green-100 text-green-800'"
              >
                <mat-icon class="!size-4 !text-base" aria-hidden="true">{{ isMissing(type) ? 'error_outline' : 'check_circle' }}</mat-icon>
                {{ label(type) }}
                <span class="font-normal">· {{ coverage(type) }}</span>
              </li>
            }
          </ul>
          @if (desk().missingDocuments.length && canUpload()) {
            <p class="m-0 mt-2 text-sm text-amber-700">Add these before forwarding the application.</p>
          }
        </div>
      }

      @if (!desk().documents.length) {
        <p class="m-0 rounded-lg border border-dashed border-gray-300 p-6 text-center text-sm text-gray-500">
          No documents on this application yet.
        </p>
      } @else {
        <ul class="m-0 p-0 list-none divide-y divide-gray-100 rounded-lg border border-gray-200" aria-label="Documents on this application">
          @for (doc of desk().documents; track doc.uid) {
            <li class="flex flex-wrap items-center gap-3 px-4 py-3">
              <mat-icon class="text-primary" aria-hidden="true">{{ doc.fromProfile ? 'badge' : 'description' }}</mat-icon>
              <div class="flex-1 min-w-0">
                <div class="text-sm font-medium text-gray-900 truncate">{{ doc.name || label(doc.attachmentType) }}</div>
                <div class="text-xs text-gray-500">
                  {{ label(doc.attachmentType) }} ·
                  @if (doc.fromProfile && !doc.onCase) {
                    <span class="text-primary">From the applicant's profile</span>
                  } @else if (doc.pending) {
                    <span class="text-amber-700">Waiting to be filed at {{ desk().currentStep?.name }}</span>
                  } @else {
                    Filed at {{ doc.stepName }}{{ doc.fromProfile ? ' (from the profile)' : '' }}
                  }
                  @if (doc.uploadedAt) {
                    · added {{ doc.uploadedAt | date: 'mediumDate' }}
                  }
                  @if (doc.uploadedBy) {
                    by {{ doc.uploadedBy }}
                  }
                </div>
              </div>
              <button mat-icon-button type="button" matTooltip="View" [attr.aria-label]="'View ' + (doc.name || '')" (click)="view(doc)">
                <mat-icon>visibility</mat-icon>
              </button>
              @if (doc.pending && !doc.fromProfile && canUpload()) {
                <button
                  mat-icon-button
                  type="button"
                  matTooltip="Remove"
                  class="text-danger"
                  [attr.aria-label]="'Remove ' + (doc.name || '')"
                  [disabled]="busy()"
                  (click)="remove(doc)"
                >
                  <mat-icon>delete</mat-icon>
                </button>
              }
            </li>
          }
        </ul>
      }
    </section>
  `,
})
export class DeskApplicationDocuments {
  private readonly fs = inject(FetchService);
  private readonly vs = inject(ViewService);
  private readonly notify = inject(NotificationService);

  readonly desk = input.required<DeskApplication>();
  /** Fired after a document is added or removed, so the page reloads the application. */
  readonly changed = output<void>();

  readonly busy = signal(false);
  private readonly added$ = new Subject<unknown>();

  /** Only the staff the case is waiting for may add documents, and only while it is open. */
  readonly canUpload = computed(() => this.desk().mine && !this.desk().finished);

  /** The step's missing types first, then its other required types, then everything else. */
  private readonly typeOptions = computed<Option[]>(() => {
    const d = this.desk();
    const first = [...d.missingDocuments, ...d.requiredDocuments.filter((t) => !d.missingDocuments.includes(t))];
    return [...first, ...ATTACHMENT_TYPES.filter((t) => !first.includes(t))].map((value) => ({
      value,
      label: this.label(value),
    }));
  });

  label(value?: string | null): string {
    return value ? (getDisplayName(value) as string) : '—';
  }

  isMissing(type: string): boolean {
    return this.desk().missingDocuments.includes(type);
  }

  /** How a required type is covered: still needed, by the applicant's profile, or by a document added here. */
  coverage(type: string): string {
    if (this.isMissing(type)) return 'still needed';
    const docs = this.desk().documents.filter((d) => d.attachmentType === type);
    return docs.some((d) => !d.fromProfile) ? 'added' : "from the applicant's profile";
  }

  openAdd(): void {
    const fp: FormParameters = {
      title: 'Add a Document',
      model: { attachmentType: this.desk().missingDocuments[0] ?? this.desk().requiredDocuments[0] },
      closeAction$: this.added$,
      fields: [
        {
          key: 'attachmentType',
          label: 'Document Type',
          hint: 'The kinds this step still needs come first',
          type: FieldType.select,
          options: this.typeOptions(),
          validations: [VALIDATOR_REQUIRED],
          class: 'col-span-full',
        },
        {
          key: 'title',
          label: 'Title',
          hint: 'What the document is, e.g. Signed sale agreement',
          type: FieldType.input,
          validations: [VALIDATOR_REQUIRED],
          class: 'col-span-full',
        },
        {
          key: 'file',
          label: 'Document',
          type: FieldType.attachment,
          acceptType: ['.pdf', '.png', '.jpg'],
          // Uploaded on selection; the path that comes back is what the document records.
          attachment: { sourceName: AttachmentSourceNameEnum.OTHERS },
          validations: [VALIDATOR_REQUIRED],
          class: 'col-span-full',
        },
      ],
      onSubmit: async (value: { attachmentType?: string; title?: string; file?: any }) => {
        const url = typeof value?.file === 'string' ? value.file : value?.file?.filePath;
        if (!url) {
          this.notify.error('The file has not finished uploading. Choose it again.');
          return;
        }
        this.busy.set(true);
        try {
          const saved = await this.fs.fetch({
            mutation: ADD_APPLICATION_DOCUMENT,
            variables: {
              processUid: this.desk().application.id,
              attachmentType: value.attachmentType,
              title: value.title,
              url,
            },
            notify: true,
          });
          if (saved) {
            this.added$.next(saved);
            this.changed.emit();
          }
        } finally {
          this.busy.set(false);
        }
      },
    };
    this.vs.openModal(FormComponent, fp, '40%');
  }

  async remove(doc: DeskDocument): Promise<void> {
    const confirmed = await firstValueFrom(
      this.notify
        .confirm({
          title: 'Remove Document',
          message: `Remove "${doc.name}" from this application?`,
          confirmText: 'REMOVE',
          icon: 'delete',
          confirmButtonColor: 'red',
        })
        .afterClosed(),
    );
    if (!confirmed) return;
    this.busy.set(true);
    try {
      await this.fs.fetch({
        notify: true,
        mutation: REMOVE_APPLICATION_DOCUMENT,
        variables: { processUid: this.desk().application.id, attachmentUid: doc.uid },
      });
      this.changed.emit();
    } finally {
      this.busy.set(false);
    }
  }

  /** Opens the document in a new tab (or downloads it, for types a browser cannot show). */
  async view(doc: DeskDocument): Promise<void> {
    const file = await this.fs.fetch({
      query: DESK_APPLICATION_DOCUMENT,
      variables: { attachmentUid: doc.uid, processUid: this.desk().application.id },
      fetchPolicy: 'network-only',
    });
    if (!file?.data) {
      this.notify.error('The document could not be read');
      return;
    }
    const raw = String(file.data).includes(',') ? String(file.data).split(',', 2)[1] : String(file.data);
    const extension = String(file.mediaType ?? '').replace('.', '').toLowerCase();
    const bytes = Uint8Array.from(atob(raw), (c) => c.charCodeAt(0));
    const blob = new Blob([bytes], { type: MIME[extension] ?? 'application/octet-stream' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.target = '_blank';
    link.rel = 'noopener';
    if (!MIME[extension]) {
      link.download = file.name ?? 'document';
    }
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 60_000);
  }
}

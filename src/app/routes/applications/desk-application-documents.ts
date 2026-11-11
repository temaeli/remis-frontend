import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  computed,
  inject,
  input,
  output,
  signal,
  viewChild,
} from '@angular/core';
import { DatePipe } from '@angular/common';
import { FetchService } from '@shared/fetch/fetch.service';
import { NotificationService } from '@shared/services/notification.service';
import { getDisplayName } from '@shared/components/view-component/view.helpers';
import {
  ATTACHMENT_TYPES,
  DESK_APPLICATION_DOCUMENT,
  DeskApplication,
  DeskDocument,
  REMOVE_APPLICATION_DOCUMENT,
  UPLOAD_APPLICATION_DOCUMENT,
} from './application-desk.shared';

/** The largest file accepted, matching the backend. */
const MAX_BYTES = 10 * 1024 * 1024;

const MIME: Record<string, string> = {
  pdf: 'application/pdf',
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  gif: 'image/gif',
  doc: 'application/msword',
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  xls: 'application/vnd.ms-excel',
  xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
};

/**
 * The documents on an application. Staff holding a role on the step it waits
 * at upload the step's documents here; they are filed against the action taken
 * at the step, and the case cannot move on until every required one is in.
 */
@Component({
  selector: 'app-desk-application-documents',
  imports: [DatePipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <section class="rounded-lg bg-white p-5" aria-labelledby="documents-heading">
      <h2 id="documents-heading" class="text-xs font-semibold text-gray-500 uppercase tracking-widest mb-3">Documents</h2>

      @if (canUpload()) {
        @if (desk().requiredDocuments.length) {
          <div class="mb-3">
            <p class="text-sm text-gray-700 mb-2">
              Step {{ desk().currentStep?.name }} requires:
            </p>
            <ul class="flex flex-wrap gap-2" aria-label="Documents this step requires">
              @for (type of desk().requiredDocuments; track type) {
                <li
                  class="rounded-full px-3 py-1 text-xs font-semibold"
                  [class]="isMissing(type) ? 'bg-amber-100 text-amber-800' : 'bg-green-100 text-green-800'"
                >
                  {{ isMissing(type) ? '✗' : '✓' }} {{ label(type) }}
                  <span class="sr-only">{{ isMissing(type) ? '(still needed)' : '(uploaded)' }}</span>
                </li>
              }
            </ul>
            @if (desk().missingDocuments.length) {
              <p class="mt-2 text-sm text-amber-700">Upload these before forwarding the application.</p>
            }
          </div>
        }

        <form class="flex flex-wrap items-end gap-3 rounded-md border border-dashed border-gray-300 p-3" (submit)="$event.preventDefault(); upload()">
          <label class="flex flex-col text-xs font-semibold text-gray-600">
            Kind of document
            <select
              class="mt-1 rounded-md border border-gray-300 px-2 py-1.5 text-sm font-normal text-gray-900"
              [value]="type()"
              (change)="chooseType($any($event.target).value)"
            >
              @for (option of typeOptions(); track option) {
                <option [value]="option" [selected]="option === type()">{{ label(option) }}</option>
              }
            </select>
          </label>
          <label class="flex flex-col text-xs font-semibold text-gray-600">
            File (up to 10 MB)
            <input
              #fileInput
              type="file"
              class="mt-1 text-sm font-normal text-gray-900"
              (change)="pick($any($event.target).files?.[0] ?? null)"
            />
          </label>
          <button
            type="submit"
            class="rounded-md bg-primary px-4 py-2 text-sm font-semibold text-white hover:opacity-90 disabled:opacity-50"
            [disabled]="!file() || busy()"
          >
            {{ busy() ? 'Uploading…' : 'Upload' }}
          </button>
        </form>
      }

      @if (!desk().documents.length) {
        <p class="mt-3 text-sm text-gray-600">No documents on this application yet.</p>
      } @else {
        <div class="mt-3 overflow-x-auto">
          <table class="w-full text-sm">
            <caption class="sr-only">Documents on this application, newest first</caption>
            <thead>
              <tr class="text-left text-xs font-semibold uppercase tracking-widest text-gray-500 border-b border-gray-200">
                <th scope="col" class="py-2 pr-3">Document</th>
                <th scope="col" class="py-2 pr-3">Kind</th>
                <th scope="col" class="py-2 pr-3">Step</th>
                <th scope="col" class="py-2 pr-3">Uploaded</th>
                <th scope="col" class="py-2"><span class="sr-only">Actions</span></th>
              </tr>
            </thead>
            <tbody>
              @for (doc of desk().documents; track doc.uid) {
                <tr class="border-b border-gray-100">
                  <td class="py-2 pr-3 font-medium text-gray-900">{{ doc.name || '—' }}</td>
                  <td class="py-2 pr-3 text-gray-900">{{ label(doc.attachmentType) }}</td>
                  <td class="py-2 pr-3">
                    @if (doc.pending) {
                      <span class="text-amber-700">Waiting to be filed at {{ desk().currentStep?.name }}</span>
                    } @else {
                      <span class="text-gray-900">{{ doc.stepName }}</span>
                    }
                  </td>
                  <td class="py-2 pr-3 text-gray-900 whitespace-nowrap">
                    {{ doc.uploadedAt | date: 'medium' }}{{ doc.uploadedBy ? ' · ' + doc.uploadedBy : '' }}
                  </td>
                  <td class="py-2 text-right whitespace-nowrap">
                    <button
                      type="button"
                      class="rounded px-2 py-1 text-xs font-semibold text-primary hover:bg-primary-50"
                      (click)="view(doc)"
                    >
                      View<span class="sr-only"> {{ doc.name }}</span>
                    </button>
                    @if (doc.pending && canUpload()) {
                      <button
                        type="button"
                        class="rounded px-2 py-1 text-xs font-semibold text-red-600 hover:bg-red-50"
                        [disabled]="busy()"
                        (click)="remove(doc)"
                      >
                        Remove<span class="sr-only"> {{ doc.name }}</span>
                      </button>
                    }
                  </td>
                </tr>
              }
            </tbody>
          </table>
        </div>
      }
    </section>
  `,
})
export class DeskApplicationDocuments {
  private readonly fs = inject(FetchService);
  private readonly notify = inject(NotificationService);

  readonly desk = input.required<DeskApplication>();
  /** Fired after an upload or removal, so the page reloads the application. */
  readonly changed = output<void>();

  readonly file = signal<File | null>(null);
  readonly busy = signal(false);
  private readonly chosenType = signal<string | null>(null);

  /** Only the staff the case is waiting for may add documents, and only while it is open. */
  readonly canUpload = computed(() => this.desk().mine && !this.desk().finished);

  /** The step's missing types first, then its other required types, then everything else. */
  readonly typeOptions = computed(() => {
    const d = this.desk();
    const first = [...d.missingDocuments, ...d.requiredDocuments.filter((t) => !d.missingDocuments.includes(t))];
    return [...first, ...ATTACHMENT_TYPES.filter((t) => !first.includes(t))];
  });

  /** The chosen kind, defaulting to the first one the step still needs. */
  readonly type = computed(() => this.chosenType() ?? this.typeOptions()[0] ?? 'DOCUMENT');

  private readonly fileInput = viewChild<ElementRef<HTMLInputElement>>('fileInput');

  chooseType(value: string): void {
    this.chosenType.set(value);
  }

  label(value?: string | null): string {
    return value ? (getDisplayName(value) as string) : '—';
  }

  isMissing(type: string): boolean {
    return this.desk().missingDocuments.includes(type);
  }

  pick(file: File | null): void {
    if (file && file.size > MAX_BYTES) {
      this.notify.warn('The file is larger than 10 MB');
      this.file.set(null);
      this.clearFileInput();
      return;
    }
    this.file.set(file);
  }

  async upload(): Promise<void> {
    const file = this.file();
    if (!file) return;
    this.busy.set(true);
    try {
      const data = await readAsDataUrl(file);
      await this.fs.fetch({
        notify: true,
        mutation: UPLOAD_APPLICATION_DOCUMENT,
        variables: {
          processUid: this.desk().application.id,
          attachmentType: this.type(),
          fileName: file.name,
          data,
        },
      });
      this.file.set(null);
      this.chosenType.set(null);
      this.clearFileInput();
      this.changed.emit();
    } finally {
      this.busy.set(false);
    }
  }

  async remove(doc: DeskDocument): Promise<void> {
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
      variables: { attachmentUid: doc.uid },
      fetchPolicy: 'network-only',
    });
    if (!file?.data) {
      this.notify.error('The document could not be read');
      return;
    }
    const bytes = Uint8Array.from(atob(file.data), (c) => c.charCodeAt(0));
    const blob = new Blob([bytes], { type: MIME[file.mediaType ?? ''] ?? 'application/octet-stream' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.target = '_blank';
    link.rel = 'noopener';
    if (!MIME[file.mediaType ?? ''] || file.mediaType?.startsWith('doc') || file.mediaType?.startsWith('xls')) {
      link.download = file.name ?? 'document';
    }
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 60_000);
  }

  private clearFileInput(): void {
    const input = this.fileInput()?.nativeElement;
    if (input) input.value = '';
  }
}

function readAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result as string);
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(file);
  });
}

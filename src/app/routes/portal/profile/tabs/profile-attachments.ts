import { ChangeDetectionStrategy, Component, OnInit, inject, output, signal } from '@angular/core';
import { DatePipe } from '@angular/common';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatTooltipModule } from '@angular/material/tooltip';
import { Subject, firstValueFrom } from 'rxjs';
import { AttachmentSourceNameEnum } from '@shared/components/generic-form/attachment/attachment.interface';
import { READ_ATTACHMENT } from '@shared/components/generic-form/attachment/attachment.graphql';
import { FieldType } from '@shared/components/generic-form/field.interface';
import { FormComponent } from '@shared/components/generic-form/form.component';
import { FormParameters } from '@shared/components/generic-form/form.interface';
import { VALIDATOR_REQUIRED } from '@shared/components/generic-form/form-constants';
import { getDisplayName } from '@shared/components/view-component/view.helpers';
import { FetchService } from '@shared/fetch/fetch.service';
import { NotificationService } from '@shared/services/notification.service';
import { ViewService } from '@shared/services/view.service';
import { ATTACHMENT_TYPE_OPTIONS } from '@routes/settings/attachment-lookups';
import {
  ADD_MY_ATTACHMENT,
  MY_ATTACHMENTS,
  MyAttachment,
  REMOVE_MY_ATTACHMENT,
} from '../profile.graphql';

/** The browser type for the extension the store records. */
const MIME: Record<string, string> = {
  pdf: 'application/pdf',
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  txt: 'text/plain',
  csv: 'text/csv',
};

/**
 * Attachments: the person's documents (`attachments_bio_data`). A file is
 * uploaded to the attachment store as soon as it is chosen, and the path that
 * comes back is what the document records — as on the staff Documents screen.
 */
@Component({
  selector: 'app-profile-attachments',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [DatePipe, MatButtonModule, MatIconModule, MatTooltipModule],
  template: `
    <div class="flex flex-col gap-4">
      <div class="flex flex-wrap items-center justify-between gap-2">
        <p class="m-0 text-sm text-gray-600">
          Upload at least one document, such as a copy of your ID.
        </p>
        <button mat-flat-button color="primary" type="button" (click)="openAdd()">
          <mat-icon>upload</mat-icon> Add Document
        </button>
      </div>

      @if (loading()) {
        <p class="m-0 text-sm text-gray-500">Loading your documents…</p>
      } @else if (!rows().length) {
        <p class="m-0 rounded-lg border border-dashed border-gray-300 p-6 text-center text-sm text-gray-500">
          You have not added any documents yet.
        </p>
      } @else {
        <ul class="m-0 p-0 list-none divide-y divide-gray-100 rounded-lg border border-gray-200">
          @for (row of rows(); track row.uid) {
            <li class="flex flex-wrap items-center gap-3 px-4 py-3">
              <mat-icon class="text-primary">description</mat-icon>
              <div class="flex-1 min-w-0">
                <div class="text-sm font-medium text-gray-900 truncate">{{ row.name }}</div>
                <div class="text-xs text-gray-500">
                  {{ label(row.attachmentType) }}
                  @if (row.createdAt) {
                    · added {{ row.createdAt | date: 'mediumDate' }}
                  }
                </div>
              </div>
              <button mat-icon-button type="button" matTooltip="View" (click)="view(row)">
                <mat-icon>visibility</mat-icon>
              </button>
              <button mat-icon-button type="button" matTooltip="Remove" class="text-danger" (click)="remove(row)">
                <mat-icon>delete</mat-icon>
              </button>
            </li>
          }
        </ul>
      }
    </div>
  `,
})
export class ProfileAttachments implements OnInit {
  private readonly fs = inject(FetchService);
  private readonly vs = inject(ViewService);
  private readonly notify = inject(NotificationService);

  /** After a document is added or removed, so the page can re-check completeness. */
  readonly changed = output<void>();

  readonly rows = signal<MyAttachment[]>([]);
  readonly loading = signal(true);

  private readonly added$ = new Subject<unknown>();

  ngOnInit(): void {
    void this.load();
  }

  label(value?: string): string {
    return value ? (getDisplayName(value) as string) : '';
  }

  openAdd(): void {
    const fp: FormParameters = {
      title: 'Add a Document',
      model: {},
      closeAction$: this.added$,
      fields: [
        {
          key: 'attachmentType',
          label: 'Document Type',
          type: FieldType.select,
          options: ATTACHMENT_TYPE_OPTIONS,
          validations: [VALIDATOR_REQUIRED],
          class: 'col-span-full',
        },
        {
          key: 'title',
          label: 'Title',
          hint: 'What the document is, e.g. National ID copy',
          type: FieldType.input,
          validations: [VALIDATOR_REQUIRED],
          class: 'col-span-full',
        },
        {
          key: 'file',
          label: 'Document',
          type: FieldType.attachment,
          acceptType: ['.pdf', '.png', '.jpg'],
          // Uploaded on selection; the store files it under the person's documents.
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
        const saved = await this.fs.fetch({
          mutation: ADD_MY_ATTACHMENT,
          variables: { attachmentType: value.attachmentType, title: value.title, url },
          notify: true,
        });
        if (saved) {
          this.added$.next(saved);
          await this.load();
          this.changed.emit();
        }
      },
    };
    this.vs.openModal(FormComponent, fp, '40%');
  }

  async remove(row: MyAttachment): Promise<void> {
    const confirmed = await firstValueFrom(
      this.notify
        .confirm({
          title: 'Remove Document',
          message: `Remove "${row.name}" from your profile?`,
          confirmText: 'REMOVE',
          confirmButtonColor: 'red',
        })
        .afterClosed(),
    );
    if (!confirmed) return;
    const removed = await this.fs.fetch({
      mutation: REMOVE_MY_ATTACHMENT,
      variables: { uid: row.uid },
      notify: true,
    });
    if (removed) {
      await this.load();
      this.changed.emit();
    }
  }

  async view(row: MyAttachment): Promise<void> {
    const file = await this.fs.fetch({ query: READ_ATTACHMENT, variables: { filePath: row.url } });
    const base64: string | undefined = file?.dataBinary ?? file?.data;
    if (!base64) {
      this.notify.error('The file could not be opened');
      return;
    }
    const raw = base64.includes(',') ? base64.split(',', 2)[1] : base64;
    const extension = String(file?.mediaType ?? row.url.split('.').pop() ?? '')
      .replace('.', '')
      .toLowerCase();
    const bytes = Uint8Array.from(atob(raw), (c) => c.charCodeAt(0));
    const blob = new Blob([bytes], { type: MIME[extension] ?? 'application/octet-stream' });
    window.open(URL.createObjectURL(blob), '_blank');
  }

  private async load(): Promise<void> {
    try {
      const list = await this.fs.fetch({ query: MY_ATTACHMENTS, list: true, fetchPolicy: 'network-only' });
      this.rows.set(Array.isArray(list) ? list : []);
    } finally {
      this.loading.set(false);
    }
  }
}

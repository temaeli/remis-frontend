import { ViewService } from '@shared/services/view.service';
import { blobToBase64, downloadBlob } from '../details/util/base-64/base-64.helpers';
import type { AttachmentParameter } from './view-attachment.component';

/**
 * Shows a PDF in the system's document popup (the same viewer the attachment
 * fields use), with a Download button in its header. The viewer's own toolbar
 * also prints and downloads.
 *
 * The viewer is loaded on demand: it brings the PDF library with it.
 */
export async function openPdfPopup(vs: ViewService, pdf: Blob, fileName: string, title: string): Promise<void> {
  const data = await blobToBase64(pdf);
  const { ViewAttachmentComponent } = await import('./view-attachment.component');
  vs.openDialog({
    component: ViewAttachmentComponent,
    width: '90%',
    maxWidth: '920px',
    minHeight: '640px',
    data: {
      attachment: { data, extension: '.pdf', fileName, blob: pdf, attachmentTitle: title },
      title,
      actionButtons: [
        {
          icon: 'download',
          label: 'Download',
          class: 'bg-primary px-4 text-white',
          labelClass: 'ps-1',
          click: () => downloadBlob(pdf, fileName),
        },
      ],
    } as AttachmentParameter,
  });
}

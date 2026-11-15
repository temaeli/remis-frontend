import { gql } from '@apollo/client/core';
import { Subject } from 'rxjs';

import { ActionButton } from '@shared/components/action-buttons/action-buttons.inteface';
import { AttachmentSourceNameEnum } from '@shared/components/generic-form/attachment/attachment.interface';
import { BaseComponent } from '@shared/components/base-componet/base-component';
import { FieldType } from '@shared/components/generic-form/field.interface';
import { VALIDATOR_REQUIRED } from '@shared/components/generic-form/form-constants';
import { FormComponent } from '@shared/components/generic-form/form.component';
import { FormParameters } from '@shared/components/generic-form/form.interface';
import { responseGqlFields } from '@shared/fetch/graphql.constants';
import { entityLink$ } from '@shared/lookup/lookup.links';

/** Files the upload as a document and links it to the inspection, in one call. */
export const ADD_INSPECTION_EVIDENCE = gql`
  mutation addInspectionEvidence($inspectionUid: String, $filePath: String, $title: String) {
    addInspectionEvidence(inspectionUid: $inspectionUid, filePath: $filePath, title: $title) {
      ${responseGqlFields('uid')}
    }
  }
`;

/** One piece of evidence on an inspection: the link row, and the document. */
export interface InspectionEvidence {
  uid: string;
  attachment?: {
    id: string;
    name?: string | null;
    url?: string | null;
    attachmentType?: string | null;
  } | null;
}

export const INSPECTION_EVIDENCE = gql`
  query inspectionAttachmentsByInspection($inspectionUid: String) {
    inspectionAttachmentsByInspection(inspectionUid: $inspectionUid) {
      uid
      attachment {
        id
        name
        url
        attachmentType
      }
    }
  }
`;

/** Takes the evidence off the inspection (the link row). */
export const REMOVE_INSPECTION_EVIDENCE = gql`
  mutation unlinkInspectionAttachment($uid: String) {
    unlinkInspectionAttachment(uid: $uid) {
      ${responseGqlFields('uid')}
    }
  }
`;

/** The title typed for it: the stored name without the inspection number and code added on save. */
export const evidenceTitle = (name?: string | null): string =>
  (name ?? '').replace(/ - \S+ #[0-9a-f]{8}$/, '');

/** What the attachment field holds once its upload is done: the path, or an object carrying it. */
export const uploadedPath = (file: unknown): string | undefined =>
  typeof file === 'string' ? file : ((file as { filePath?: string } | null)?.filePath ?? undefined);

/**
 * Add evidence: choose a photo or document, optionally name it, and it is on
 * the inspection. No separate "New document" and "Link" steps.
 */
export const addEvidenceBtn = (comp: BaseComponent, inspectionUid?: string): ActionButton => ({
  icon: 'upload_file',
  label: 'Add evidence',
  class: 'btn-add-primary',
  permissions: ['ROLE_CREATE_INSPECTION_ATTACHMENT', 'ROLE_UPDATE_INSPECTION_ATTACHMENT'],
  click: () => {
    if (!inspectionUid) return;
    const close$ = new Subject<void>();
    const form: FormParameters = {
      title: 'Add evidence',
      model: {},
      fields: [
        {
          key: 'file',
          label: 'Photo or document',
          hint: 'Image or PDF',
          type: FieldType.attachment,
          acceptType: ['.pdf', '.png', '.jpg'],
          attachment: { sourceName: AttachmentSourceNameEnum.INSPECTION },
          validations: [VALIDATOR_REQUIRED],
          class: 'col-span-full',
        },
        {
          key: 'title',
          label: 'Title',
          hint: 'Optional, e.g. Cracked wall; "Evidence" when left blank',
          type: FieldType.input,
          validations: [],
          class: 'col-span-full',
        },
      ],
      closeAction$: close$,
      onSubmit: async (value: { file?: unknown; title?: string }) => {
        const filePath = uploadedPath(value?.file);
        if (!filePath) return;
        await comp.fs.fetch({
          mutation: ADD_INSPECTION_EVIDENCE,
          variables: { inspectionUid, filePath, title: value?.title || null },
          notify: true,
          successFn: () => {
            entityLink$.next(true);
            close$.next();
          },
        });
      },
    };
    comp.vs?.openModal(FormComponent, form, '32rem', undefined, { maxWidth: '95vw' });
  },
});

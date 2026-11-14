import { gql } from '@apollo/client/core';
import { Subject } from 'rxjs';

import { BaseComponent } from '@shared/components/base-componet/base-component';
import { FormComponent } from '@shared/components/generic-form/form.component';
import { FormParameters } from '@shared/components/generic-form/form.interface';
import { FieldType } from '@shared/components/generic-form/field.interface';
import { VALIDATOR_REQUIRED } from '@shared/components/generic-form/form-constants';
import { ActionButton } from '@shared/components/action-buttons/action-buttons.inteface';
import { MORE_BTN } from '@shared/components/data-grid/data-grid.constants';
import { ContentParameter } from '@shared/components/view-component/view-interface';
import { responseGqlFields } from '@shared/fetch/graphql.constants';
import { CORE_STATUS_OPTIONS } from '@routes/settings/settings-lookups';

/**
 * The statuses an inspection has taken — `inspections_statuses`: a label of the
 * shared `statuses` enum, since when, and who set it. Newest first.
 *
 * Who set it is whoever records it; the backend takes it from the login, so the
 * form does not ask.
 */

/** Notifies the panel that a status was recorded or removed. */
export const inspectionStatus$ = new Subject<unknown>();

const statusLabel = (value?: string): string =>
  CORE_STATUS_OPTIONS.find((option) => option.value === value)?.label ?? value ?? '';

const statusRowGqlFields = `
  uid
  status
  since
  actor {
    id
    name
  }
`;

const INSPECTION_STATUSES = gql`
  query inspectionStatusesByInspection($inspectionUid: String) {
    inspectionStatusesByInspection(inspectionUid: $inspectionUid) {
      ${statusRowGqlFields}
    }
  }
`;

const SAVE_INSPECTION_STATUS = gql`
  mutation saveInspectionStatus($input: InspectionStatusChangeDtoInput) {
    saveInspectionStatus(input: $input) {
      ${responseGqlFields(statusRowGqlFields)}
    }
  }
`;

const DELETE_INSPECTION_STATUS = gql`
  mutation deleteInspectionStatus($uid: String) {
    deleteInspectionStatus(uid: $uid) {
      ${responseGqlFields(statusRowGqlFields)}
    }
  }
`;

function recordBtn(comp: BaseComponent, inspectionUid?: string): ActionButton {
  return {
    icon: 'add',
    label: 'Record Status',
    class: 'btn-add-primary',
    click: () => {
      const close$ = new Subject<void>();
      const formParameter: FormParameters = {
        model: {},
        title: 'Record Status',
        fields: [
          {
            key: 'status',
            label: 'Status',
            type: FieldType.select,
            options: CORE_STATUS_OPTIONS,
            validations: [VALIDATOR_REQUIRED],
            class: 'col-span-full',
          },
          {
            key: 'since',
            label: 'Since',
            hint: 'Now when left out',
            type: FieldType.dateTime,
            class: 'col-span-full',
          },
        ],
        closeAction$: close$,

        onSubmit: async (value: { status?: string; since?: string }) => {
          await comp.fs.fetch({
            notify: true,
            variables: {
              input: { inspectionUid, status: value?.status, since: value?.since || null },
            },
            mutation: SAVE_INSPECTION_STATUS,
            successFn: (res) => {
              inspectionStatus$.next(res?.data);
              close$.next();
            },
          });
        },
      };

      comp.vs?.openModal(FormComponent, formParameter, '40%');
    },
    permissions: ['ROLE_CREATE_INSPECTION_STATUS', 'ROLE_UPDATE_INSPECTION_STATUS'],
  };
}

function removeBtn(comp: BaseComponent): ActionButton {
  return {
    icon: 'block',
    label: 'Remove',
    class: 'text-danger',
    confirmDataMapper: (row: { status?: string }) => ({
      title: 'Remove Status',
      confirmText: 'REMOVE',
      confirmButtonColor: 'red',
      message: `Remove <b class='text-danger'>${statusLabel(row?.status)}</b> from this inspection's history?`,
    }),
    click: async (row: { uid?: string }) => {
      await comp.fs.fetch({
        notify: true,
        loadingOn: 'content',
        variables: { uid: row?.uid },
        mutation: DELETE_INSPECTION_STATUS,
        successFn: (res) => inspectionStatus$.next(res?.data),
      });
    },
    permissions: ['ROLE_DELETE_INSPECTION_STATUS'],
  };
}

/** One inspection's status history, for its detail page. */
export const inspectionStatusesPanel = (
  comp: BaseComponent,
  inspectionUid?: string,
): ContentParameter => ({
  type: 'table',
  name: 'Statuses',
  label: 'Statuses',
  icon: 'flag',
  permissions: ['ROLE_VIEW_ALL_INSPECTION_STATUS', 'ROLE_VIEW_INSPECTION_STATUS'],
  keyColumns: [
    'index',
    { field: 'status', header: 'Status', valueFn: (row: { status?: string }) => statusLabel(row?.status) },
    { field: 'since', header: 'Since' },
    { field: 'actor', header: 'Set by', valueFn: (row: { actor?: { name?: string } }) => row?.actor?.name ?? '' },
    'actions',
  ],
  headerButtons: [recordBtn(comp, inspectionUid)],
  actionButtons: [{ ...MORE_BTN, buttons: [removeBtn(comp)] }],
  reloadActions$: [inspectionStatus$],
  fetchParameter: { query: INSPECTION_STATUSES, variables: { inspectionUid } },
});

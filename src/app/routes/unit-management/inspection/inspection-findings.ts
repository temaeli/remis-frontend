import { gql } from '@apollo/client/core';
import { Subject } from 'rxjs';

import { ActionButton } from '@shared/components/action-buttons/action-buttons.inteface';
import { BaseComponent } from '@shared/components/base-componet/base-component';
import { FieldType } from '@shared/components/generic-form/field.interface';
import { VALIDATOR_REQUIRED } from '@shared/components/generic-form/form-constants';
import { FormComponent } from '@shared/components/generic-form/form.component';
import { FormParameters } from '@shared/components/generic-form/form.interface';
import { responseGqlFields } from '@shared/fetch/graphql.constants';
import { entityLink$ } from '@shared/lookup/lookup.links';

/** Writes what was found (`findings`) and puts it on the inspection, in one call. */
export const ADD_INSPECTION_FINDING = gql`
  mutation addInspectionFinding($inspectionUid: String, $name: String, $description: String) {
    addInspectionFinding(inspectionUid: $inspectionUid, name: $name, description: $description) {
      ${responseGqlFields('uid')}
    }
  }
`;

/**
 * The Findings panel's one button: say what was found, and it is on the
 * inspection. Each finding belongs to the inspection that found it.
 */
export const addFindingBtn = (comp: BaseComponent, inspectionUid?: string): ActionButton => ({
  icon: 'add',
  label: 'Add finding',
  class: 'btn-add-primary',
  permissions: ['ROLE_CREATE_INSPECTION_FINDING', 'ROLE_UPDATE_INSPECTION_FINDING'],
  click: () => {
    if (!inspectionUid) return;
    const close$ = new Subject<void>();
    const form: FormParameters = {
      title: 'Add finding',
      model: {},
      fields: [
        {
          key: 'name',
          label: 'Finding',
          hint: 'In a few words, e.g. Fire exit blocked',
          type: FieldType.input,
          validations: [VALIDATOR_REQUIRED],
          class: 'col-span-full',
        },
        {
          key: 'description',
          label: 'Details',
          hint: 'What, how many, where, e.g. Ground-floor exit stacked with boxes',
          type: FieldType.textarea,
          validations: [VALIDATOR_REQUIRED],
          class: 'col-span-full',
        },
      ],
      closeAction$: close$,
      onSubmit: async (value: { name?: string; description?: string }) => {
        await comp.fs.fetch({
          mutation: ADD_INSPECTION_FINDING,
          variables: { inspectionUid, name: value?.name, description: value?.description },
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

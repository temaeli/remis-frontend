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

/** Writes the item (`objectsid`) and puts it on the inspection, in one call. */
export const ADD_INSPECTION_ITEM = gql`
  mutation addInspectionItem(
    $inspectionUid: String
    $name: String
    $description: String
    $subcategoryUid: String
  ) {
    addInspectionItem(
      inspectionUid: $inspectionUid
      name: $name
      description: $description
      subcategoryUid: $subcategoryUid
    ) {
      ${responseGqlFields('uid')}
    }
  }
`;

const ALL_SUBCATEGORIES = gql`
  query allSubcategories {
    allSubcategories {
      id
      name
    }
  }
`;

/**
 * The Items panel's one button: name the item and its subcategory, and it is on
 * the inspection. No separate "create an object" and "link it" steps.
 */
export const addItemBtn = (comp: BaseComponent, inspectionUid?: string): ActionButton => ({
  icon: 'add',
  label: 'Add item',
  class: 'btn-add-primary',
  permissions: ['ROLE_CREATE_INSPECTION_OBJECTS_ID', 'ROLE_UPDATE_INSPECTION_OBJECTS_ID'],
  click: () => {
    if (!inspectionUid) return;
    const close$ = new Subject<void>();
    const form: FormParameters = {
      title: 'Add item',
      model: {},
      fields: [
        {
          key: 'name',
          label: 'Item',
          hint: 'What is inspected, e.g. Fire extinguishers',
          type: FieldType.input,
          validations: [VALIDATOR_REQUIRED],
          class: 'col-span-full',
        },
        {
          key: 'subcategoryUid',
          label: 'Subcategory',
          type: FieldType.select,
          optionsVariables: {
            labelKey: 'name',
            valueKey: 'id',
            fetchParameter: { query: ALL_SUBCATEGORIES },
          },
          validations: [VALIDATOR_REQUIRED],
          class: 'col-span-full',
        },
        {
          key: 'description',
          label: 'Description',
          hint: 'Optional: make, quantity, condition',
          type: FieldType.textarea,
          validations: [],
          class: 'col-span-full',
        },
      ],
      closeAction$: close$,
      onSubmit: async (value: { name?: string; description?: string; subcategoryUid?: string }) => {
        await comp.fs.fetch({
          mutation: ADD_INSPECTION_ITEM,
          variables: {
            inspectionUid,
            name: value?.name,
            description: value?.description || null,
            subcategoryUid: value?.subcategoryUid,
          },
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

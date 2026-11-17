import { gql } from '@apollo/client/core';
import { Validators } from '@angular/forms';
import { Subject } from 'rxjs';

import { FetchService } from '@shared/fetch/fetch.service';
import { responseGqlFields } from '@shared/fetch/graphql.constants';
import { ViewService } from '@shared/services/view.service';
import { NotificationService } from '@shared/services/notification.service';
import { FormComponent } from '@shared/components/generic-form/form.component';
import { FormParameters } from '@shared/components/generic-form/form.interface';
import { FieldType } from '@shared/components/generic-form/field.interface';
import { VALIDATOR_REQUIRED } from '@shared/components/generic-form/form-constants';

/**
 * GePG Bill Payment Push, as the screens use it: GePG sends a payment prompt to
 * the payer's phone for the bill's control number. The bill shows as paid once
 * the payer approves and GePG's payment notification arrives, not when the
 * prompt is sent. See remis-backend PushToPayService.
 */

export interface PushToPayResult {
  reqId?: string;
  ackId?: string;
  stsCode?: string;
  stsDesc?: string;
  phone?: string;
  amount?: number;
  currency?: string;
}

export const PUSH_BILL_TO_PAY = gql`
  mutation pushBillToPay($billUid: String, $phoneNumber: String) {
    pushBillToPay(billUid: $billUid, phoneNumber: $phoneNumber) {
      ${responseGqlFields('reqId ackId stsCode stsDesc phone amount currency')}
    }
  }
`;

/** Staff pushing a bill for someone else: the backend lets this role push any bill. */
export const PUSH_TO_PAY_START_PERMISSIONS = ['ROLE_CREATE_GEPG_PUSH_TO_PAY_REQUEST'];

/** A Tanzanian mobile number: 07XXXXXXXX, 06XXXXXXXX, or the same after 255 / +255. */
const PHONE_PATTERN = /^\s*(\+?255|0)?[67]\d{8}\s*$/;

/**
 * Asks for the payer's phone number, then asks GePG to push the bill to it.
 *
 * The backend explains a refusal itself (no control number, expired, GePG's
 * own status such as "7213 Bill has expired") and the fetch service shows it.
 *
 * @param phone the number to offer, e.g. the payer's on the bill
 */
export function openPushToPay(
  vs: ViewService,
  fs: FetchService,
  notify: NotificationService,
  billUid: string,
  phone?: string | null,
): void {
  const close$ = new Subject<void>();
  const formParameter: FormParameters = {
    model: { phoneNumber: phone ?? '' },
    title: 'Pay by Mobile',
    fields: [
      {
        key: 'phoneNumber',
        label: 'Mobile Number',
        hint: 'GePG sends a payment prompt to this phone; approve it there with your PIN',
        type: FieldType.input,
        placeholder: '0766723821',
        validations: [
          VALIDATOR_REQUIRED,
          {
            name: 'pattern',
            validator: Validators.pattern(PHONE_PATTERN),
            message: 'Enter a mobile number such as 0766723821 or 255766723821',
          },
        ],
        class: 'col-span-full',
      },
    ],
    closeAction$: close$,
    onSubmit: async (value: any) => {
      const result = await fs.fetch({
        mutation: PUSH_BILL_TO_PAY,
        variables: { billUid, phoneNumber: value?.phoneNumber },
        loadingOn: 'content',
        notifyError: true,
      });
      const sent: PushToPayResult | undefined = result?.data ?? result;
      if (!sent?.ackId) return;
      close$.next();
      notify.success(
        `Payment prompt sent to ${sent.phone}. Approve it on the phone; ` +
          'the bill shows as paid once GePG confirms the payment.',
        8000,
      );
    },
  };
  vs.openModal(FormComponent, formParameter, '40%');
}

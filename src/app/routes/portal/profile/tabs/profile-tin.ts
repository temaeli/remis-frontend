import { ChangeDetectionStrategy, Component, computed, inject, input, output } from '@angular/core';
import { MatIconModule } from '@angular/material/icon';
import { FieldType } from '@shared/components/generic-form/field.interface';
import { FormComponent } from '@shared/components/generic-form/form.component';
import { FormParameters } from '@shared/components/generic-form/form.interface';
import { VALIDATOR_REQUIRED } from '@shared/components/generic-form/form-constants';
import { FetchService } from '@shared/fetch/fetch.service';
import { MyProfileDetails, SAVE_MY_TIN } from '../profile.graphql';

interface TinForm {
  local: boolean;
  tinNumber: string;
}

/** 123456789 → 123-456-789, the way TRA prints it. Anything else is shown as stored. */
const formatTin = (tin?: string | null): string =>
  tin && /^\d{9}$/.test(tin) ? `${tin.slice(0, 3)}-${tin.slice(3, 6)}-${tin.slice(6)}` : (tin ?? '');

/**
 * TIN: the person's taxpayer identification number. Bills raised for them —
 * including those a workflow step raises on an application — are issued under
 * it, so the portal cannot be used without one.
 */
@Component({
  selector: 'app-profile-tin',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FormComponent, MatIconModule],
  template: `
    <div class="flex flex-col gap-4">
      <p class="m-0 text-sm text-gray-600">
        Bills for your applications are issued under your Taxpayer Identification Number (TIN).
        Changing it here applies to bills raised from now on.
      </p>

      @if (profile()?.tinNumber; as tin) {
        <div class="flex items-center gap-2 text-sm">
          <span class="text-gray-500">On file:</span>
          <span class="font-semibold text-gray-900">{{ format(tin) }}</span>
          @if (profile()?.tinVerified) {
            <span class="px-2 py-0.5 rounded-full text-xs font-semibold bg-success/10 text-success">Verified</span>
          } @else {
            <span class="px-2 py-0.5 rounded-full text-xs font-semibold bg-gray-100 text-gray-600">
              Not yet verified
            </span>
          }
        </div>
      }

      @for (fp of [formConfig()]; track fp) {
        <app-form [fp]="fp" />
      }
    </div>
  `,
})
export class ProfileTin {
  private readonly fs = inject(FetchService);

  readonly profile = input<MyProfileDetails | null>(null);
  readonly saved = output<MyProfileDetails>();

  readonly format = formatTin;

  readonly formConfig = computed<FormParameters>(() => {
    const p = this.profile();
    const local = p?.tinLocal ?? p?.local !== false;
    return {
      model: {
        local,
        tinNumber: local ? formatTin(p?.tinNumber) : (p?.tinNumber ?? ''),
      },
      fields: [
        {
          key: 'local',
          label: 'Issued By',
          type: FieldType.select,
          options: [
            { value: true, label: 'Tanzania Revenue Authority (TRA)' },
            { value: false, label: 'Another country' },
          ],
          validations: [VALIDATOR_REQUIRED],
        },
        {
          key: 'tinNumber',
          label: 'TIN',
          hint: 'A TRA TIN has 9 digits, e.g. 123-456-789',
          type: FieldType.input,
          validations: [VALIDATOR_REQUIRED],
        },
        {
          key: 'submit',
          type: FieldType.submit,
          label: 'Save TIN',
          class: 'md:col-span-2',
        },
      ],
      fieldsClass: 'grid grid-cols-1 md:grid-cols-2 gap-x-4 gap-y-1',
      showFooter: false,
      onSubmit: (value: TinForm) => this.save(value),
    };
  });

  async save(value: TinForm): Promise<void> {
    const result: MyProfileDetails | undefined = await this.fs.fetch({
      mutation: SAVE_MY_TIN,
      variables: { tinNumber: value.tinNumber, local: value.local !== false },
      notify: true,
    });
    if (result) this.saved.emit(result);
  }
}

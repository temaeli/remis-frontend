import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import {
  AbstractControl,
  FormBuilder,
  ReactiveFormsModule,
  ValidationErrors,
  Validators,
} from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { MatSelectModule } from '@angular/material/select';
import { Router, RouterLink } from '@angular/router';
import { settings$ } from '@core/settings/settings.store';
import { VALIDATOR_PERSON_EMAIL } from '@shared/components/generic-form/form-constants';
import { NotificationService } from '@shared/services/notification.service';
import { RegistrationService } from './registration.service';

/** The special characters the password rule accepts — and the only ones it does. */
const SPECIALS = '@$!%*?&';

/** Tanzania's country code, which every mobile number here starts with. */
const COUNTRY_CODE = '255';

/**
 * A Tanzanian mobile in full international form: 255, then nine digits. Someone
 * registering is saved as local, and the backend takes a local number above
 * 255000000000 (bio_data46 to 48), so that one is the only one left out.
 */
const MOBILE_PATTERN = /^255(?!0{9}$)\d{9}$/;

/** One rule of the password, shown as a line of the checklist. */
interface PasswordRule {
  label: string;
  met: (value: string) => boolean;
}

const PASSWORD_RULES: PasswordRule[] = [
  { label: 'At least 8 characters', met: (v) => v.length >= 8 },
  { label: 'Uppercase (A–Z)', met: (v) => /[A-Z]/.test(v) },
  { label: 'Lowercase (a–z)', met: (v) => /[a-z]/.test(v) },
  { label: 'Number (0–9)', met: (v) => /\d/.test(v) },
  { label: `One of ${SPECIALS.split('').join(' ')}`, met: (v) => /[@$!%*?&]/.test(v) },
];

/** Characters outside letters, digits and the accepted specials, which the rule refuses. */
const NOT_ALLOWED = /[^A-Za-z\d@$!%*?&]/;

/** The backend's rule, unchanged: VALIDATOR_STRONG_PASSWORD. */
const STRONG_PASSWORD = /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[@$!%*?&])[A-Za-z\d@$!%*?&]{8,}$/;

/** How strong a password reads, for the bar under it. */
interface Strength {
  /** Segments lit, 0 to 4. */
  level: number;
  label: string;
  tone: 'none' | 'weak' | 'fair' | 'good' | 'strong';
}

type RegistrationMode = 'choose' | 'manual' | 'nida';
type NidaMethod = 'OTP' | 'QUESTIONS';
type NidaStep = 'identity' | 'challenge' | 'account' | 'email';

/**
 * Only a password the rule accepts can read Good or Strong: one that misses a
 * rule tops out at Fair, so the bar never shows green for something the form
 * will refuse.
 */
const strengthOf = (value: string): Strength => {
  if (!value) return { level: 0, label: '', tone: 'none' };
  const met = PASSWORD_RULES.filter((rule) => rule.met(value)).length;
  if (NOT_ALLOWED.test(value) || met <= 2) return { level: 1, label: 'Weak', tone: 'weak' };
  if (met < PASSWORD_RULES.length) return { level: 2, label: 'Fair', tone: 'fair' };
  return value.length >= 12
    ? { level: 4, label: 'Strong', tone: 'strong' }
    : { level: 3, label: 'Good — 12 or more characters makes it strong', tone: 'good' };
};

/** The two password fields must agree; the error sits on the group. */
const passwordsMatch = (group: AbstractControl): ValidationErrors | null => {
  const password = group.get('password')?.value;
  const confirm = group.get('confirmPassword')?.value;
  return password && confirm && password !== confirm ? { mismatch: true } : null;
};

/**
 * Registration entry point for both NIDA-verified and manual accounts. NIDA
 * identifiers, challenge answers, passwords and issued tokens stay in memory
 * while the applicant completes the chosen registration path.
 */
@Component({
  selector: 'app-register',
  imports: [
    ReactiveFormsModule,
    RouterLink,
    MatFormFieldModule,
    MatInputModule,
    MatIconModule,
    MatButtonModule,
    MatSelectModule,
  ],
  templateUrl: './register.component.html',
  styleUrl: './register.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'block h-full' },
})
export class RegisterComponent {
  private readonly registration = inject(RegistrationService);
  private readonly notify = inject(NotificationService);
  private readonly router = inject(Router);
  private readonly fb = inject(FormBuilder);

  readonly animation = settings$.value.animations?.auth;
  readonly rules = PASSWORD_RULES;
  readonly specials = SPECIALS;

  readonly sending = signal(false);
  readonly showPassword = signal(false);
  readonly showConfirm = signal(false);
  readonly mode = signal<RegistrationMode>('choose');
  readonly nidaStep = signal<NidaStep>('identity');
  readonly nidaMethod = signal<NidaMethod>('OTP');
  readonly nidaBusy = signal(false);
  readonly nidaVerificationToken = signal<string | null>(null);
  readonly nidaQuestion = signal<{ rqCode: string; english: string; swahili: string } | null>(null);
  readonly nidaChallengeMessage = signal('');

  readonly form = this.fb.nonNullable.group(
    {
      firstName: ['', [Validators.required, Validators.maxLength(100)]],
      secondName: ['', [Validators.required, Validators.maxLength(100)]],
      thirdName: ['', [Validators.required, Validators.maxLength(100)]],
      // Required, and chosen: no answer is picked for them.
      gender: this.fb.control<'MALE' | 'FEMALE' | null>(null, Validators.required),
      email: ['', [Validators.required, VALIDATOR_PERSON_EMAIL.validator]],
      // Opens with the country code in place, so only the nine digits are typed.
      mobileNumber: [COUNTRY_CODE, [Validators.required, Validators.pattern(MOBILE_PATTERN)]],
      password: ['', [Validators.required, Validators.pattern(STRONG_PASSWORD)]],
      confirmPassword: ['', [Validators.required]],
    },
    { validators: passwordsMatch },
  );

  /** NIDA details and challenge answers stay in memory only. */
  readonly nidaForm = this.fb.nonNullable.group({
    nin: ['', [Validators.required, Validators.pattern(/^\d{20}$/)]],
    phone: [COUNTRY_CODE, [Validators.required, Validators.pattern(MOBILE_PATTERN)]],
    otp: ['', [Validators.required]],
    answer: ['', [Validators.required]],
  });

  readonly nidaAccountForm = this.fb.nonNullable.group(
    {
      email: ['', [Validators.required, VALIDATOR_PERSON_EMAIL.validator]],
      password: ['', [Validators.required, Validators.pattern(STRONG_PASSWORD)]],
      confirmPassword: ['', [Validators.required]],
    },
    { validators: passwordsMatch },
  );

  readonly nidaEmailCodeForm = this.fb.nonNullable.group({
    code: ['', [Validators.required, Validators.pattern(/^\d{6}$/)]],
  });

  private readonly password = toSignal(this.form.controls.password.valueChanges, {
    initialValue: '',
  });
  private readonly confirm = toSignal(this.form.controls.confirmPassword.valueChanges, {
    initialValue: '',
  });

  readonly strength = computed(() => strengthOf(this.password()));
  readonly ruleStates = computed(() =>
    PASSWORD_RULES.map((rule) => ({ label: rule.label, met: rule.met(this.password()) })),
  );
  readonly hasDisallowed = computed(() => NOT_ALLOWED.test(this.password()));
  readonly confirmState = computed<'empty' | 'match' | 'mismatch'>(() => {
    if (!this.confirm()) return 'empty';
    return this.confirm() === this.password() ? 'match' : 'mismatch';
  });

  /**
   * Keeps the mobile in the 255 form while it is typed: only digits, always
   * starting 255, at most twelve. A number typed or pasted the local way, with
   * a leading 0, has the 0 replaced by 255; one that starts 255 is left alone.
   * Deleting into the code puts it back, so the field is never without it.
   */
  formatMobile(event: Event): void {
    const box = event.target as HTMLInputElement;
    let digits = box.value.replace(/\D/g, '');
    if (digits.startsWith('0')) digits = COUNTRY_CODE + digits.slice(1);
    else if (!digits.startsWith(COUNTRY_CODE))
      digits = COUNTRY_CODE + digits.replace(/^2?5?5?/, '');
    const formatted = digits.slice(0, 12);
    box.value = formatted;
    this.form.controls.mobileNumber.setValue(formatted);
  }

  chooseNida(): void {
    this.mode.set('nida');
    this.nidaStep.set('identity');
  }

  chooseManual(): void {
    this.mode.set('manual');
  }

  backToOptions(): void {
    this.resetNidaFlow();
    this.mode.set('choose');
  }

  setNidaMethod(method: NidaMethod): void {
    this.nidaMethod.set(method);
    this.nidaChallengeMessage.set('');
  }

  /** Keeps the NIDA mobile in Tanzania's international format. */
  formatNidaPhone(event: Event): void {
    const box = event.target as HTMLInputElement;
    let digits = box.value.replace(/\D/g, '');
    if (digits.startsWith('0')) digits = COUNTRY_CODE + digits.slice(1);
    else if (!digits.startsWith(COUNTRY_CODE))
      digits = COUNTRY_CODE + digits.replace(/^2?5?5?/, '');
    const formatted = digits.slice(0, 12);
    box.value = formatted;
    this.nidaForm.controls.phone.setValue(formatted);
  }

  async beginNidaVerification(): Promise<void> {
    const nin = this.nidaForm.controls.nin;
    nin.markAsTouched();
    if (nin.invalid) return;

    const method = this.nidaMethod();
    const phone = this.nidaForm.controls.phone;
    if (method === 'OTP') {
      phone.markAsTouched();
      if (phone.invalid) return;
    }

    this.nidaBusy.set(true);
    const request =
      method === 'OTP'
        ? { nin: nin.value.trim(), otpRequest: true, phone: phone.value.trim() }
        : { nin: nin.value.trim(), otpRequest: false };
    const response = await this.registration.verifyNin(request);
    this.nidaBusy.set(false);
    this.handleNidaVerification(response, true);
  }

  async submitNidaChallenge(): Promise<void> {
    const nin = this.nidaForm.controls.nin.value.trim();
    let response: import('./registration.service').NidaRegistrationResponse;
    if (this.nidaMethod() === 'OTP') {
      const otp = this.nidaForm.controls.otp;
      otp.markAsTouched();
      if (otp.invalid) return;
      this.nidaBusy.set(true);
      response = await this.registration.verifyNin({
        nin,
        otpRequest: true,
        otp: otp.value.trim(),
      });
    } else {
      const answer = this.nidaForm.controls.answer;
      answer.markAsTouched();
      if (answer.invalid) return;
      const question = this.nidaQuestion();
      if (!question) {
        this.notify.error('Restart NIDA verification and try again.');
        return;
      }
      this.nidaBusy.set(true);
      response = await this.registration.verifyNin({
        nin,
        rqCode: question.rqCode,
        qnAnsw: answer.value.trim(),
      });
    }
    this.nidaBusy.set(false);
    this.handleNidaVerification(response, false);
  }

  private handleNidaVerification(
    response: import('./registration.service').NidaRegistrationResponse,
    initial: boolean,
  ): void {
    const message = response.message || 'NIDA verification could not be completed.';
    if (response.verificationToken) {
      this.nidaVerificationToken.set(response.verificationToken);
      this.nidaQuestion.set(null);
      this.nidaChallengeMessage.set('');
      this.nidaStep.set('account');
      this.notify.success(message);
      return;
    }

    if (this.nidaMethod() === 'OTP' && initial && response.otpSent) {
      this.nidaStep.set('challenge');
      this.nidaChallengeMessage.set(message);
      this.notify.success(message);
      return;
    }

    if (this.nidaMethod() === 'QUESTIONS' && response.rqCode) {
      this.nidaQuestion.set({
        rqCode: response.rqCode,
        english: response.qnEn || '',
        swahili: response.qnSw || '',
      });
      this.nidaForm.controls.answer.setValue('');
      this.nidaStep.set('challenge');
      this.nidaChallengeMessage.set(message);
      return;
    }

    this.nidaChallengeMessage.set(message);
    this.notify.error(message);
  }

  async requestNidaEmailCode(): Promise<void> {
    if (this.nidaAccountForm.invalid) {
      this.nidaAccountForm.markAllAsTouched();
      return;
    }
    const verificationToken = this.nidaVerificationToken();
    if (!verificationToken) {
      this.notify.error('NIDA verification has expired. Start again.');
      this.nidaStep.set('identity');
      return;
    }

    const { email, password } = this.nidaAccountForm.getRawValue();
    this.nidaBusy.set(true);
    const response = await this.registration.requestNidaEmailCode({
      email: email.trim(),
      password,
      verificationToken,
    });
    this.nidaBusy.set(false);

    if (response.code !== 200) {
      this.notify.error(response.message || 'Could not send the verification code.');
      return;
    }
    this.nidaStep.set('email');
    this.notify.success(response.message || 'Verification code sent. Check your email and NIDA phone.');
  }

  async createNidaAccount(): Promise<void> {
    const code = this.nidaEmailCodeForm.controls.code;
    code.markAsTouched();
    if (code.invalid) return;

    const verificationToken = this.nidaVerificationToken();
    if (!verificationToken) {
      this.notify.error('NIDA verification has expired. Start again.');
      this.nidaStep.set('identity');
      return;
    }

    const { email, password } = this.nidaAccountForm.getRawValue();
    this.nidaBusy.set(true);
    const emailVerification = await this.registration.verifyNidaEmailCode(email.trim(), code.value.trim());
    if (emailVerification.code !== 200 || !emailVerification.registrationToken) {
      this.nidaBusy.set(false);
      this.notify.error(emailVerification.message || 'The email verification code is not valid.');
      return;
    }

    const created = await this.registration.createNidaAccount({
      email: email.trim(),
      password,
      verificationToken,
      registrationToken: emailVerification.registrationToken,
    });
    this.nidaBusy.set(false);
    if (created.code !== 200) {
      this.notify.error(created.message || 'Could not create the account.');
      return;
    }

    const message = created.message || 'Your NIDA-verified account has been created. You can sign in.';
    this.resetNidaFlow();
    this.mode.set('choose');
    this.notify.success(message);
    void this.router.navigate(['/auth', 'login']);
  }

  restartNidaVerification(): void {
    this.nidaVerificationToken.set(null);
    this.nidaQuestion.set(null);
    this.nidaChallengeMessage.set('');
    this.nidaForm.controls.otp.setValue('');
    this.nidaForm.controls.answer.setValue('');
    this.nidaAccountForm.reset({ email: '', password: '', confirmPassword: '' });
    this.nidaEmailCodeForm.reset({ code: '' });
    this.nidaStep.set('identity');
  }

  private resetNidaFlow(): void {
    this.nidaForm.reset({ nin: '', phone: COUNTRY_CODE, otp: '', answer: '' });
    this.nidaAccountForm.reset({ email: '', password: '', confirmPassword: '' });
    this.nidaEmailCodeForm.reset({ code: '' });
    this.nidaStep.set('identity');
    this.nidaMethod.set('OTP');
    this.nidaBusy.set(false);
    this.nidaVerificationToken.set(null);
    this.nidaQuestion.set(null);
    this.nidaChallengeMessage.set('');
  }

  async submit(): Promise<void> {
    if (this.form.invalid || this.sending()) {
      this.form.markAllAsTouched();
      return;
    }
    const { confirmPassword: _confirm, gender, ...details } = this.form.getRawValue();
    if (!gender) return;

    this.sending.set(true);
    const answer = await this.registration.requestCode({
      ...details,
      gender,
      firstName: details.firstName.trim(),
      secondName: details.secondName.trim(),
      thirdName: details.thirdName.trim(),
      email: details.email.trim(),
      mobileNumber: details.mobileNumber.trim(),
    });
    this.sending.set(false);

    if (!answer.ok) {
      this.notify.error(answer.message);
      return;
    }
    this.notify.success(answer.message);
    this.router.navigate(['auth', 'register', 'otp']);
  }
}

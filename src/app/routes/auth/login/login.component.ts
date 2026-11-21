import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { MatButtonModule } from '@angular/material/button';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { FetchService } from '@shared/fetch/fetch.service';
import { settings$ } from '@core/settings/settings.store';
import { peekUnitToApplyFor } from '@routes/home/published-units';
import { AuthService } from '../auth.service';
import { LoginCredentials, User } from '../auth.interface';

/**
 * Signing in, in the same frosted card as registering (register.component.scss,
 * shared below), so the two auth pages read as one: kicker, heading and lead,
 * one group of fields, the full-width action, the links underneath.
 *
 * Only the look is new. The credentials still go to AuthService.login, and the
 * person lands where they did: staff on their modules, applicants on the
 * portal, or straight on the unit's application when they came from Apply.
 */
@Component({
  selector: 'app-login',
  imports: [ReactiveFormsModule, MatFormFieldModule, MatInputModule, MatIconModule, MatButtonModule, RouterLink],
  templateUrl: './login.component.html',
  // The registration card's styles first, then the few things that differ here.
  styleUrls: ['../register/register.component.scss', './login.component.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class LoginComponent {
  private readonly router = inject(Router);
  private readonly auth = inject(AuthService);
  private readonly fs = inject(FetchService);
  private readonly fb = inject(FormBuilder);

  readonly animation = settings$.value.animations?.auth;

  readonly form = this.fb.nonNullable.group({
    username: ['', [Validators.required]],
    password: ['', [Validators.required]],
  });

  readonly showPassword = signal(false);
  readonly signingIn = signal(false);
  readonly errorMessage = signal<string | null>(null);

  async submit(): Promise<void> {
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      return;
    }
    if (this.signingIn()) return;

    const { username, password } = this.form.getRawValue();
    const payload: LoginCredentials = { username: username.trim(), password };

    this.errorMessage.set(null);
    this.signingIn.set(true);
    try {
      await this.fs.fetch({
        fetchFn: () => this.auth.login(payload),
        successFn: (user: unknown) => this.redirectUser(user as User),
        failedFn: (err: unknown) => this.handleLoginError(err),
      });
    } finally {
      this.signingIn.set(false);
    }
  }

  private handleLoginError(err: unknown): void {
    const error = (err as { error?: { error_description?: string; error?: string } })?.error;
    // The OAuth server's own words when it gives them.
    this.errorMessage.set(error?.error_description || error?.error || 'Sign-in failed. Check your email and password.');
  }

  /**
   * Staff to their modules, external users (isStaff === false) to their portal —
   * or, when they came from Apply on a unit on the home page, straight to its
   * application.
   */
  private redirectUser(user: User): void {
    if (user?.isStaff === true) {
      void this.router.navigateByUrl('/staff-landing');
    } else if (user?.isStaff === false) {
      const unitUid = peekUnitToApplyFor();
      if (unitUid) {
        void this.router.navigate(['/portal/applications'], { queryParams: { unit: unitUid } });
      } else {
        void this.router.navigateByUrl('/portal');
      }
    } else {
      // Type unknown: home, whose guard sends an external user on to the portal.
      void this.router.navigateByUrl('/home');
    }
  }
}

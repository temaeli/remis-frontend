import { inject } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';
import { AuthService } from '@routes/auth/auth.service';
import { FetchService } from '@shared/fetch/fetch.service';
import { NotificationService } from '@shared/services/notification.service';
import { MY_PROFILE_COMPLETENESS, ProfileCompleteness } from './profile.graphql';

/**
 * The user whose profile was last found complete. Once it is complete the guard
 * stops asking the server on every portal page: that round trip stood between
 * each click and the page opening. The profile page updates it whenever it reads
 * the status, so removing something from the profile takes effect there; and
 * the backend still checks completeness when an application is submitted.
 */
let completeFor: string | null = null;

const userKey = (auth: AuthService): string | null => {
  const user = auth.user$.value;
  return user?.uid ?? user?.username ?? null;
};

/** Called by the profile page with the status it just read. */
export const rememberProfileStatus = (auth: AuthService, status: ProfileCompleteness | null): void => {
  completeFor = status?.complete ? userKey(auth) : null;
};

/**
 * Keeps an external user with an incomplete profile on the Profile page: every
 * other portal page needs the details billing and applications rely on.
 */
export const profileCompleteGuard: CanActivateFn = async () => {
  const auth = inject(AuthService);
  if (auth.userType() !== 'external') return true;

  const key = userKey(auth);
  if (key && completeFor === key) return true;

  const router = inject(Router);
  const fs = inject(FetchService);
  const notify = inject(NotificationService);

  try {
    const status: ProfileCompleteness | undefined = await fs.fetch({
      query: MY_PROFILE_COMPLETENESS,
      fetchPolicy: 'network-only',
      notifyError: false,
      showLoading: false,
    });
    if (!status || status.complete) {
      if (status?.complete) completeFor = key;
      return true;
    }

    completeFor = null;
    notify.info(`Complete your profile first. Still missing: ${status.missing.join(', ')}.`);
    return router.parseUrl('/portal/profile');
  } catch {
    return true;
  }
};

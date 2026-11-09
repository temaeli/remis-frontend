import { inject } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';
import { AuthService } from '@routes/auth/auth.service';
import { FetchService } from '@shared/fetch/fetch.service';
import { NotificationService } from '@shared/services/notification.service';
import { MY_PROFILE_COMPLETENESS, ProfileCompleteness } from './profile.graphql';

/**
 * Keeps an external user on their profile until it is complete: personal
 * details and identification, contact and address, a TIN (billing cannot raise
 * a bill without one), at least one document, and every declaration accepted.
 * Any other portal page sends them back to the profile with a note of what is
 * missing.
 *
 * Put on every portal route except `profile` itself. Staff are never held.
 *
 * Asked of the backend on every navigation, never from a cache, so filling in
 * the last item opens the rest of the portal at once. If the backend cannot be
 * reached the page opens rather than locking the person out: the backend
 * checks completeness again where it matters (applying).
 */
export const profileCompleteGuard: CanActivateFn = async () => {
  const auth = inject(AuthService);
  if (auth.userType() !== 'external') return true;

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
    if (!status || status.complete) return true;

    notify.info(`Complete your profile first. Still missing: ${status.missing.join(', ')}.`);
    return router.parseUrl('/portal/profile');
  } catch {
    return true;
  }
};

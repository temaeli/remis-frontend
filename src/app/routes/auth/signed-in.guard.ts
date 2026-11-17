import { inject } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';

import { AuthService } from './auth.service';

/**
 * Lets in anyone signed in, staff or external.
 *
 * For pages both kinds of user reach, such as the card payment result GePG
 * sends a payer back to. Someone not signed in goes to the login page, and
 * comes back here afterwards through `redirectUrl`, which the auth service
 * follows once the user is loaded.
 */
export const signedInGuard: CanActivateFn = (_route, state) => {
  const auth = inject(AuthService);
  const router = inject(Router);

  if (auth.check()) return true;
  try {
    localStorage.setItem('redirectUrl', state.url);
  } catch {
    // Storage refused: the user lands on their home after signing in instead.
  }
  return router.parseUrl('/auth/login');
};

import {
  ChangeDetectionStrategy,
  Component,
  OnDestroy,
  OnInit,
  computed,
  inject,
  signal,
} from '@angular/core';
import { ActivatedRoute, Router } from '@angular/router';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';

import { FetchService } from '@shared/fetch/fetch.service';
import { AuthService } from '@routes/auth/auth.service';

import {
  CARD_PAYMENT_RETURN_KEY,
  CARD_PAYMENT_SESSION,
  CardPaymentSession,
  CardPaymentStatus,
} from './card-payment';

/** How often to ask again while GePG has not confirmed, and for how long. */
const POLL_MS = 4_000;
const POLL_FOR_MS = 3 * 60_000;

/** What the page shows. `waiting` covers PENDING and an answer not yet read. */
type View = 'waiting' | 'confirming' | 'paid' | 'declined' | 'slow' | 'unknown';

/**
 * Where GePG sends a payer back after the card page.
 *
 * GePG redirects to the backend, which records the result and forwards here
 * with `?reqId=…&outcome=…`. `outcome` is only a first hint from an unsigned
 * message, so the page asks `cardPaymentSession` until GePG's signed advice
 * has made the attempt COMPLETED, or the card was declined, or it has waited
 * three minutes.
 *
 * Hand-built rather than from the shared components: it is a single status
 * card with a live spinner, which page-header, details and no-content do not
 * express. It sits outside the staff shell and the portal, because both staff
 * and payers land on it.
 */
@Component({
  selector: 'app-card-payment-result',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [MatButtonModule, MatIconModule, MatProgressSpinnerModule],
  host: { class: 'min-h-screen flex items-center justify-center bg-gray-50 p-4' },
  template: `
    <article
      class="w-full max-w-md bg-white rounded-xl shadow-sm p-6 flex flex-col items-center gap-4 text-center"
      role="status"
      aria-live="polite"
    >
      @switch (view()) {
        @case ('paid') {
          <mat-icon class="!size-14 !text-[56px] text-success" aria-hidden="true">check_circle</mat-icon>
          <h1 class="m-0 text-xl font-semibold">Payment received</h1>
          <p class="m-0 text-gray-600">
            GePG has confirmed your card payment. The bill now shows it as paid.
          </p>
        }
        @case ('declined') {
          <mat-icon class="!size-14 !text-[56px] text-danger" aria-hidden="true">cancel</mat-icon>
          <h1 class="m-0 text-xl font-semibold">The card was not charged</h1>
          <p class="m-0 text-gray-600">
            Nothing was taken from your card. Go back to the bill to try again with another card,
            or pay with the control number through a bank or mobile money.
          </p>
        }
        @case ('slow') {
          <mat-icon class="!size-14 !text-[56px] text-warning" aria-hidden="true">schedule</mat-icon>
          <h1 class="m-0 text-xl font-semibold">Still waiting for GePG</h1>
          <p class="m-0 text-gray-600">
            @if (session()?.status === 'APPROVED') {
              Your card was charged. GePG has not confirmed the payment yet; the bill will show it
              as paid once it does. You do not need to pay again.
            } @else {
              We have not heard the result yet. Check the bill in a few minutes before paying
              again.
            }
          </p>
        }
        @case ('unknown') {
          <mat-icon class="!size-14 !text-[56px] text-gray-400" aria-hidden="true">help</mat-icon>
          <h1 class="m-0 text-xl font-semibold">We could not read the result</h1>
          <p class="m-0 text-gray-600">
            Check the bill: a payment GePG confirms shows there. Contact support if you were
            charged and the bill is not paid within an hour.
          </p>
        }
        @default {
          <mat-spinner diameter="48" aria-hidden="true" />
          <h1 class="m-0 text-xl font-semibold">
            {{ view() === 'confirming' ? 'Confirming your payment' : 'Getting the result' }}
          </h1>
          <p class="m-0 text-gray-600">
            {{
              view() === 'confirming'
                ? 'Your card was charged. Waiting for GePG to confirm it. Do not pay again.'
                : 'This takes a few seconds.'
            }}
          </p>
        }
      }

      @if (session()?.billHeader?.assignedNumber; as bill) {
        <p class="m-0 text-xs text-gray-500">Bill {{ bill }} · reference {{ session()?.reqId }}</p>
      }

      <button mat-flat-button type="button" class="mt-2" (click)="back()">
        <mat-icon>arrow_back</mat-icon> Back to the bill
      </button>
    </article>
  `,
})
export class CardPaymentResult implements OnInit, OnDestroy {
  private readonly fs = inject(FetchService);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly auth = inject(AuthService);

  readonly session = signal<CardPaymentSession | null>(null);
  private readonly timedOut = signal(false);
  private readonly failed = signal(false);

  readonly view = computed<View>(() => {
    const status: CardPaymentStatus | null | undefined = this.session()?.status;
    if (status === 'COMPLETED') return 'paid';
    if (status === 'REJECTED') return 'declined';
    if (this.timedOut()) return 'slow';
    if (this.failed()) return 'unknown';
    return status === 'APPROVED' ? 'confirming' : 'waiting';
  });

  private reqId: string | null = null;
  private timer: ReturnType<typeof setTimeout> | null = null;
  private until = 0;

  async ngOnInit(): Promise<void> {
    const params = this.route.snapshot.queryParamMap;
    this.reqId = params.get('reqId');
    if (!this.reqId) {
      // The backend could not read GePG's answer. Its hint is all there is.
      this.failed.set(true);
      return;
    }
    this.until = Date.now() + POLL_FOR_MS;
    await this.check();
  }

  ngOnDestroy(): void {
    if (this.timer) clearTimeout(this.timer);
  }

  /** Asks once, then again in a few seconds unless the answer is final or time is up. */
  private async check(): Promise<void> {
    const result = await this.fs.fetch({
      query: CARD_PAYMENT_SESSION,
      variables: { reqId: this.reqId },
      showLoading: false,
      notifyError: false,
      fetchPolicy: 'network-only',
    });
    const session: CardPaymentSession | undefined = result?.data ?? result;
    if (session?.reqId) {
      this.session.set(session);
    } else if (!this.session()) {
      this.failed.set(true);
      return;
    }
    const final = session?.status === 'COMPLETED' || session?.status === 'REJECTED';
    if (final) return;
    if (Date.now() >= this.until) {
      this.timedOut.set(true);
      return;
    }
    this.timer = setTimeout(() => void this.check(), POLL_MS);
  }

  /** Back where "Pay by card" was pressed, or the user's home when that is not known. */
  back(): void {
    let to: string | null = null;
    try {
      to = sessionStorage.getItem(CARD_PAYMENT_RETURN_KEY);
      sessionStorage.removeItem(CARD_PAYMENT_RETURN_KEY);
    } catch {
      to = null;
    }
    const home = this.auth.userType() === 'external' ? '/portal' : '/home';
    void this.router.navigateByUrl(to && to.startsWith('/') ? to : home);
  }
}

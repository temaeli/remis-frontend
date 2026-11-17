import { gql } from '@apollo/client/core';
// Relative, not @shared/…: the unit tests run under vitest, which has no path aliases.
import { responseGqlFields } from '../../../shared/fetch/graphql.constants';
import type { FetchService } from '../../../shared/fetch/fetch.service';

/**
 * GePG card payment (Visa / Mastercard), as the screens use it.
 *
 * A payer presses "Pay by card" on a bill; {@link payByCard} asks the backend to
 * open a GePG session for that bill and sends the browser to GePG's card page.
 * GePG sends the payer back to the result page (`/card-payment`), which shows
 * the outcome. See remis-backend docs/gepg-card-payment.md.
 *
 * Only GePG's signed payment advice marks a bill paid. Until it arrives, a card
 * that went through shows as APPROVED, "confirming", never as paid.
 */

/** Where an attempt is: the newest row of its status history. */
export type CardPaymentStatus = 'PENDING' | 'APPROVED' | 'REJECTED' | 'COMPLETED';

export interface CardPaymentSession {
  uid?: string;
  reqId?: string;
  status?: CardPaymentStatus | null;
  createdAt?: string;
  paymentPageUrl?: string | null;
  billHeader?: { id?: string; assignedNumber?: string } | null;
}

const sessionFields = `
  uid
  reqId
  status
  createdAt
  paymentPageUrl
  billHeader { id assignedNumber }
`;

/** Starts paying one bill by card; the whole control number it is on is paid. */
export const START_CARD_PAYMENT = gql`
  mutation startCardPayment($billUid: String) {
    startCardPayment(billUid: $billUid) {
      ${responseGqlFields(sessionFields)}
    }
  }
`;

/** One attempt, for the result page. A payer sees only their own. */
export const CARD_PAYMENT_SESSION = gql`
  query cardPaymentSession($reqId: String) {
    cardPaymentSession(reqId: $reqId) {
      ${responseGqlFields(sessionFields)}
    }
  }
`;

/** A bill's attempts, newest first, for staff. */
export const CARD_PAYMENT_SESSIONS_OF_BILL_HEADER = gql`
  query cardPaymentSessionsOfBillHeader($billHeaderUid: String) {
    cardPaymentSessionsOfBillHeader(billHeaderUid: $billHeaderUid) {
      ${sessionFields}
    }
  }
`;

/** Staff who may see every attempt on a bill. */
export const CARD_PAYMENT_VIEW_ALL_PERMISSIONS = [
  'ROLE_VIEW_ALL_CARD_PAYMENT_SESSION',
  'ROLE_VIEW_ALL_BILL_HEADER',
];

/** Where the result page sends the payer back to. Session storage: this tab only. */
export const CARD_PAYMENT_RETURN_KEY = 'cardPaymentReturn';

/** The status as the payer reads it. */
export const CARD_PAYMENT_STATUS_LABELS: Record<CardPaymentStatus, string> = {
  PENDING: 'Waiting for the card',
  APPROVED: 'Card charged, confirming with GePG',
  REJECTED: 'Card not charged',
  COMPLETED: 'Paid',
};

/**
 * Asks the backend for a GePG card session for this bill and, when it opens,
 * sends the browser to GePG's card page.
 *
 * The backend explains a refusal itself ("Bill ... has no control number yet",
 * "is with bank ..., which does not take card payments") and `notifyError`
 * shows it. Nothing is shown on success: the page is about to change.
 *
 * @param returnTo where the result page offers to send the payer back to;
 *                 the current page by default
 * @returns false when the payment could not start
 */
export async function payByCard(
  fs: FetchService,
  billUid: string,
  returnTo?: string,
): Promise<boolean> {
  const result = await fs.fetch({
    mutation: START_CARD_PAYMENT,
    variables: { billUid },
    loadingOn: 'content',
    notifyError: true,
  });
  const session: CardPaymentSession | undefined = result?.data ?? result;
  if (!session?.paymentPageUrl) return false;

  try {
    const here = location.pathname + location.search;
    sessionStorage.setItem(CARD_PAYMENT_RETURN_KEY, returnTo ?? here);
  } catch {
    // Private browsing can refuse storage; the result page then offers home.
  }
  location.assign(session.paymentPageUrl);
  return true;
}

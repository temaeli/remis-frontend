import { gql } from '@apollo/client/core';

/** One of the user's applications: a case on a workflow. */
export interface Application {
  id: string;
  assignedNumber: string;
  description?: string;
  createdAt?: string;
  /** From the latest action on the case; SUBMITTED until someone acts on it. */
  status?: string;
  workflowDefinition?: { id: string; name?: string; description?: string; applicationType?: string };
  /** The unit(s) the application is about, for rent, lease, hire, buy and reserve. */
  linkedUnits?: { id: string; name?: string; assignedNumber?: string; area?: number }[];
}

/**
 * The signed-in person's own applications. `feedback` true gives complaints and
 * other feedback only, false the rest, omitted everything. The details page
 * picks one out of it.
 */
export const MY_APPLICATIONS = gql`
  query myApplications($feedback: Boolean) {
    myApplications(feedback: $feedback) {
      id
      assignedNumber
      description
      createdAt
      status
      linkedUnits {
        id
        name
        assignedNumber
        area
      }
      workflowDefinition {
        id
        name
        description
        applicationType
      }
    }
  }
`;

/** One line of a bill. */
export interface ApplicationBillItem {
  name?: string;
  quantity?: number;
  unitAmount?: number;
  amount?: number;
  /** The line as the printed bill and receipt list it. */
  description?: string;
}

/** One payment GePG reported against a bill: what its Exchequer Receipt shows. */
export interface ApplicationBillReceipt {
  receiptNumber?: string;
  receivedFrom?: string;
  amount?: number;
  balance?: number;
  totalBilled?: number;
  billReference?: string;
  paymentControlNumber?: string;
  paymentDate?: string;
  channel?: string;
}

/** One account a bill can be paid into. */
export interface ApplicationBillAccount {
  bank?: string;
  accountName?: string;
  accountNumber?: string;
  swiftCode?: string;
}

/** A bill raised on one of the user's applications, when staff acted at a step that charges something. */
export interface ApplicationBill {
  uid: string;
  /** The bill's detail (bill_details) id: what a card payment is started on. */
  billDetailUid?: string | null;
  billNumber?: string;
  /** Null until GePG issues one. */
  controlNumber?: string | null;
  stepName?: string;
  description?: string;
  amount?: number;
  currency?: string;
  raisedAt?: string;
  expiresAt?: string;
  status?: string;
  items?: ApplicationBillItem[];
  /** True once what has been paid covers the bill. */
  paid?: boolean;
  totalPaid?: number;
  balance?: number;
  /** One per payment, newest first. */
  receipts?: ApplicationBillReceipt[];
  // What the printed government bill and transfer form carry.
  institution?: string;
  serviceProviderCode?: string;
  paymentReference?: string;
  payerName?: string;
  payerPhone?: string;
  currencyCode?: string;
  currencyName?: string;
  collectionCentre?: string;
  accounts?: ApplicationBillAccount[];
}

/** What a bill on an application is read with, by the applicant and by staff alike. */
export const APPLICATION_BILL_FIELDS = `
  uid
  billDetailUid
  billNumber
  controlNumber
  stepName
  description
  amount
  currency
  raisedAt
  expiresAt
  status
  items {
    name
    quantity
    unitAmount
    amount
    description
  }
  paid
  totalPaid
  balance
  receipts {
    receiptNumber
    receivedFrom
    amount
    balance
    totalBilled
    billReference
    paymentControlNumber
    paymentDate
    channel
  }
  institution
  serviceProviderCode
  paymentReference
  payerName
  payerPhone
  currencyCode
  currencyName
  collectionCentre
  accounts {
    bank
    accountName
    accountNumber
    swiftCode
  }
`;

/** The bills on one of the signed-in person's applications; another person's gives none. */
export const MY_APPLICATION_BILLS = gql`
  query myApplicationBills($processUid: String) {
    myApplicationBills(processUid: $processUid) {
      ${APPLICATION_BILL_FIELDS}
    }
  }
`;

/** One action on one of the user's applications; staff are not named. */
export interface ApplicationHistoryEntry {
  sequence?: number;
  stepName?: string;
  actionType?: string;
  status?: string;
  actedAt?: string;
  /** True when the applicant took this action themselves. */
  byYou?: boolean;
}

/** What has been done on one of the signed-in person's applications, oldest first; another person's gives none. */
export const MY_APPLICATION_HISTORY = gql`
  query myApplicationHistory($processUid: String) {
    myApplicationHistory(processUid: $processUid) {
      sequence
      stepName
      actionType
      status
      actedAt
      byYou
    }
  }
`;

/** What an action did, in the past tense, as the applicant reads it. */
const DONE_ACTIONS: Record<string, string> = {
  FORWARD: 'Moved forward',
  BACK: 'Sent back',
  APPROVE: 'Approved',
  CLOSE: 'Closed',
  SUBMIT: 'Submitted',
  REVIEW: 'Reviewed',
  REJECT: 'Rejected',
  CANCEL: 'Cancelled',
  COMPLETE: 'Completed',
  NOTIFY: 'Notified',
  JUMP: 'Moved',
};

/**
 * After the first step, SUBMIT is staff generating the step's bill, so it reads
 * that way; at step 1 it is the applicant submitting.
 */
export const actionDone = (action?: string, sequence?: number): string =>
  action === 'SUBMIT' && sequence !== undefined && sequence > 1
    ? 'Bill generated'
    : action
      ? (DONE_ACTIONS[action] ?? action)
      : '';

const DONE = [
  'APPROVED',
  'COMPLETED',
  'CERTIFICATE_ISSUED',
  'FULL_PAID',
  'EXACTLY_PAID',
  'FULL_SETTLED',
  'OVERPAID',
];
const REFUSED = ['REJECTED', 'CANCELLED', 'FAILED', 'EXPIRED', 'CONTROL_NUMBER_REJECTED'];
const WAITING_ON_APPLICANT = [
  'RETURNED',
  'NEEDS_CORRECTION',
  'WAITING_FOR_PAYMENT',
  'PARTIALLY_PAID',
  'PARTIALLY_SETTLED',
];

/** Where an application stands, as the applicant sees it. */
export type StatusGroup = 'done' | 'refused' | 'waiting' | 'inProgress';

/** Done, refused, waiting on the applicant, or with staff (everything else). */
export const statusGroup = (status?: string): StatusGroup =>
  DONE.includes(status ?? '')
    ? 'done'
    : REFUSED.includes(status ?? '')
      ? 'refused'
      : WAITING_ON_APPLICANT.includes(status ?? '')
        ? 'waiting'
        : 'inProgress';

const STATUS_CLASSES: Record<StatusGroup, string> = {
  done: 'text-success',
  refused: 'text-danger',
  waiting: 'text-amber-600',
  inProgress: 'text-blue-600',
};

/** Green when done, red when refused, amber while waiting on the applicant, blue otherwise. */
export const statusClass = (status?: string): string => STATUS_CLASSES[statusGroup(status)];

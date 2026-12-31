import { gql } from '@apollo/client/core';
import {
  HIRE_PURCHASE_SCHEDULE_FIELDS,
  HirePurchaseSchedule,
} from '@shared/components/hire-purchase-schedule/hire-purchase-schedule.component';
import { responseGqlFields } from '@shared/fetch/graphql.constants';

/** One of the user's applications: a case on a workflow. */
export interface Application {
  id: string;
  assignedNumber: string;
  description?: string;
  createdAt?: string;
  /** From the latest action on the case; DRAFT until the applicant submits it. */
  status?: string;
  /** True while it is a draft: saved, not submitted, so the work on it has not started. */
  draft?: boolean;
  workflowDefinition?: {
    id: string;
    name?: string;
    description?: string;
    applicationType?: string;
    /** The service is about a unit. */
    needsUnit?: boolean;
    /** The service buys the unit, for one of its fees. */
    booksUnit?: boolean;
  };
  /**
   * The unit(s) the application is about, for rent, lease, hire, buy and reserve,
   * with each unit's market setting (V100): a lease of a NORMAL_LEASE unit must
   * use its monthlyLeaseAmount.
   */
  linkedUnits?: {
    id: string;
    name?: string;
    assignedNumber?: string;
    area?: number;
    offerType?: string | null;
    saleAmount?: number | null;
    securityDepositAmount?: number | null;
    monthlyLeaseAmount?: number | null;
  }[];
  selectedFee?: { id: string; name?: string; amount?: number } | null;
  /** Buying a unit offered for sale: the price the application keeps; null otherwise. */
  saleAmount?: number | null;
  securityDepositAmount?: number | null;
  /** On hire purchase (V107): the down payment, the months, and the installments; null otherwise. */
  downPaymentAmount?: number | null;
  installmentMonths?: number | null;
  installmentAmount?: number | null;
  /** The last installment, which takes the cents the others leave over. */
  lastInstallmentAmount?: number | null;
  /** On hire purchase: every payment from the down payment to the last installment, with no interest. */
  hirePurchaseSchedule?: HirePurchaseSchedule | null;
  leaseDetails?: {
    id?: string;
    tenantType?: string;
    tenantBusinessName?: { uid?: string; name?: string } | null;
    intendedUse?: string;
    leaseStart?: string;
    leaseEnd?: string;
    monthlyRent?: number;
    securityDeposit?: number;
    escalationPercent?: number;
    billingFrequency?: string;
    status?: string;
  } | null;
  completedPurchase?: {
    id: string;
    assignedNumber?: string;
    name?: string;
    purchasedAt?: string;
    purchasedAmount?: number;
    /** Who bought the unit: the applicant, when the approval recorded the purchase. */
    buyerName?: string | null;
  } | null;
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
      draft
      linkedUnits {
        id
        name
        assignedNumber
        area
        offerType
        saleAmount
        securityDepositAmount
        monthlyLeaseAmount
      }
      selectedFee { id name amount }
      saleAmount
      securityDepositAmount
      downPaymentAmount
      installmentMonths
      installmentAmount
      lastInstallmentAmount
      leaseDetails {
        id
        tenantType
        tenantBusinessName { uid name }
        intendedUse
        leaseStart
        leaseEnd
        monthlyRent
        securityDeposit
        escalationPercent
        billingFrequency
        status
      }
      completedPurchase { id assignedNumber name purchasedAt purchasedAmount buyerName }
      hirePurchaseSchedule { ${HIRE_PURCHASE_SCHEDULE_FIELDS} }
      workflowDefinition {
        id
        name
        description
        applicationType
        needsUnit
        booksUnit
      }
    }
  }
`;

const DRAFT_FIELDS = responseGqlFields(`
  id
  assignedNumber
`);

/**
 * Saves an application draft. Lease details hold the unit for a limited time;
 * purchase booking or reservation begins when the draft is submitted.
 */
export const CREATE_APPLICATION_DRAFT = gql`
  mutation createApplicationDraft(
    $workflowDefinitionUid: String
    $description: String
    $unitUid: String
    $feeUid: String
    $leaseDetails: LeaseApplicationDtoInput
    $installmentMonths: Int
  ) {
    createApplicationDraft(
      workflowDefinitionUid: $workflowDefinitionUid
      description: $description
      unitUid: $unitUid
      feeUid: $feeUid
      leaseDetails: $leaseDetails
      installmentMonths: $installmentMonths
    ) {
      ${DRAFT_FIELDS}
    }
  }
`;

export const UPDATE_APPLICATION_DRAFT = gql`
  mutation updateApplicationDraft(
    $applicationUid: String
    $description: String
    $unitUid: String
    $feeUid: String
    $leaseDetails: LeaseApplicationDtoInput
    $installmentMonths: Int
  ) {
    updateApplicationDraft(
      applicationUid: $applicationUid
      description: $description
      unitUid: $unitUid
      feeUid: $feeUid
      leaseDetails: $leaseDetails
      installmentMonths: $installmentMonths
    ) {
      ${DRAFT_FIELDS}
    }
  }
`;

export const DELETE_APPLICATION_DRAFT = gql`
  mutation deleteApplicationDraft($applicationUid: String) {
    deleteApplicationDraft(applicationUid: $applicationUid) {
      ${DRAFT_FIELDS}
    }
  }
`;

/** Submits a draft, with nothing to choose: the work on it starts. */
export const SUBMIT_APPLICATION_DRAFT = gql`
  mutation submitApplicationDraft($applicationUid: String) {
    submitApplicationDraft(applicationUid: $applicationUid) {
      ${DRAFT_FIELDS}
    }
  }
`;

/** One fee set on a unit (`units_fees`): what buying it costs. */
export interface ApplicationFee {
  id: string;
  name: string;
  amount?: number;
  /** The fee's minimum payment as a percentage of its amount: on hire purchase, the down payment (V107). */
  downPaymentPercent?: number | null;
}

export const APPLICATION_UNIT_FEES = gql`
  query applicationUnitFees($unitUid: String, $applicationType: ApplicationType) {
    applicationUnitFees(unitUid: $unitUid, applicationType: $applicationType) {
      id
      name
      amount
      downPaymentPercent
    }
  }
`;

/** Every unit open for applications, for changing a draft's unit. */
export const OPEN_APPLICATION_UNITS = gql`
  query applicationUnits($projectUid: String, $unitType: UnitType) {
    applicationUnits(projectUid: $projectUid, unitType: $unitType) {
      id
      name
      assignedNumber
      area
      offerType
      saleAmount
      securityDepositAmount
      monthlyLeaseAmount
    }
  }
`;

/**
 * A unit's size as the applicant reads it, e.g. "Size 85 m²", shown as a bold
 * blue tag after the unit's name in the unit lists. Null when it has none.
 */
export const unitSizeTag = (unit: { area?: number | null }): string | null =>
  unit.area != null && Number(unit.area) > 0 ? `Size ${money(Number(unit.area))} m²` : null;

/** An amount as the applicant reads it: 5,000,000. */
export const money = (amount: number): string =>
  Number(amount).toLocaleString('en-US', { maximumFractionDigits: 2 });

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

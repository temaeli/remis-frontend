import { gql } from '@apollo/client/core';
import { responseGqlFields } from '@shared/fetch/graphql.constants';
import { APPLICATION_BILL_FIELDS, ApplicationBill } from '@routes/portal/applications/portal-application.shared';

/** One application as staff see it: the case, where it stands, and what you may do. */
export interface DeskApplication {
  application: {
    id: string;
    assignedNumber?: string;
    description?: string;
    appliedAt?: string;
    workflowDefinition?: { id: string; name?: string; applicationType?: string };
    linkedUnits?: DeskUnit[];
    selectedFee?: { id: string; name?: string; amount?: number } | null;
    /** Buying a unit offered for sale: the price the application keeps; null otherwise. */
    saleAmount?: number | null;
    securityDepositAmount?: number | null;
    /** On hire purchase (V107): the down payment, the months, and the installments; null otherwise. */
    downPaymentAmount?: number | null;
    installmentMonths?: number | null;
    installmentAmount?: number | null;
    lastInstallmentAmount?: number | null;
    leaseDetails?: {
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
    completedPurchase?: { id: string; assignedNumber?: string; name?: string; purchasedAt?: string; purchasedAmount?: number; buyerName?: string | null } | null;
  };
  applicantName?: string;
  /** Null once the application has finished its route. */
  currentStep?: { id: string; name?: string; sequence?: number } | null;
  finished: boolean;
  lastAction?: { actionType?: string; status?: string; actedAt?: string } | null;
  /** True when you hold a role on the current step, so it is waiting for you. */
  mine: boolean;
  /** What you can do at the current step. */
  actions: string[];
  /** What the current step bills; empty when it bills nothing. */
  stepCharges: DeskStepCharge[];
  /** True once the current step has billed this application. */
  stepBilled: boolean;
  /** True once every bill the current step raised is paid; until then it does not move on. */
  stepPaid: boolean;
  /**
   * True while a bill on the application is not full or exactly paid, so it
   * cannot move on: one raised here, or by the action that brought it here.
   */
  waitingForPayment: boolean;
  /** The document types the current step requires. */
  requiredDocuments: string[];
  /** Required types with no document yet; forwarding waits for them. */
  missingDocuments: string[];
  /** Every document on the application, newest first. */
  documents: DeskDocument[];
  /** True when forwarding at the current step completes the route with Approved, which also approves the lease. */
  approvesLease?: boolean;
  /** What still stands between the lease and its approval; empty when it can be approved, already is, or there is no lease. */
  leaseBlockers?: string[];
}

/** A document on an application. */
export interface DeskDocument {
  uid: string;
  name?: string;
  attachmentType?: string;
  mediaType?: string;
  uploadedAt?: string;
  uploadedBy?: string;
  /** The step it was filed at; null while pending. */
  stepName?: string | null;
  /** True until the step it was uploaded at is acted on. */
  pending: boolean;
  /** One of the applicant's own documents, from their profile (a NIDA, say). */
  fromProfile: boolean;
  /** On the application; a profile document goes on it when a step that requires it is acted on. */
  onCase: boolean;
}

/** The document kinds the database knows (remis_core_schema.attachment_types). */
export const ATTACHMENT_TYPES = [
  'NATIONAL_ID',
  'PASSPORT',
  'DRIVING_LICENSE',
  'BIRTH_CERTIFICATE',
  'MARRIAGE_CERTIFICATE',
  'DEATH_CERTIFICATE',
  'EDUCATIONAL_CERTIFICATE',
  'MEDICAL_CERTIFICATE',
  'TAXPAYER_IDENTIFICATION_NUMBER',
  'BUSINESS_REGISTRATION_NUMBER',
  'INCORPORATION_NUMBER',
  'TITLE_DEED',
  'CONTRACT',
  'INVOICE',
  'RECEIPT',
  'REPORT',
  'CERTIFICATE',
  'DOCUMENT',
  'IMAGE',
  'OTHER',
];

/** The house (unit) an application is about. */
export interface DeskUnit {
  id: string;
  name?: string;
  assignedNumber?: string;
  description?: string;
  area?: number;
  netArea?: number;
  grossArea?: number;
  floor?: { name?: string; asset?: { name?: string } };
}

/** One charge a billing step is set up to raise, before the bill is generated. */
export interface DeskStepCharge {
  templateName?: string;
  /** The action at the step that raises it, e.g. FORWARD or SUBMIT. */
  actionType?: string;
  feeName?: string;
  unitAmount?: number;
  quantity?: number;
  baseAmount?: number;
  vatRate?: number;
  discountRate?: number;
  withholdingRate?: number;
  finalAmount?: number;
  currency?: string;
  validDays?: number;
}

/** One action in an application's history. */
export interface DeskHistoryEntry {
  id: string;
  actionType?: string;
  status?: string;
  actedAt?: string;
  /** The minutes the staff member wrote with the action. */
  description?: string;
  workflowStep?: { name?: string; sequence?: number };
  actor?: { name?: string };
}

const DESK_FIELDS = `
  application {
    id
    assignedNumber
    description
    appliedAt
    workflowDefinition { id name applicationType }
    selectedFee { id name amount }
    saleAmount
    securityDepositAmount
    downPaymentAmount
    installmentMonths
    installmentAmount
    lastInstallmentAmount
    leaseDetails {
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
    linkedUnits {
      id
      name
      assignedNumber
      description
      area
      netArea
      grossArea
      floor { name asset { name } }
    }
  }
  applicantName
  currentStep { id name sequence }
  finished
  lastAction { actionType status actedAt }
  mine
  actions
  stepCharges {
    templateName
    actionType
    feeName
    unitAmount
    quantity
    baseAmount
    vatRate
    discountRate
    withholdingRate
    finalAmount
    currency
    validDays
  }
  stepBilled
  stepPaid
  waitingForPayment
  requiredDocuments
  missingDocuments
  approvesLease
  leaseBlockers
  documents {
    uid
    name
    attachmentType
    mediaType
    uploadedAt
    uploadedBy
    stepName
    pending
    fromProfile
    onCase
  }
`;

/**
 * Adds a document from a file already in the attachment store — the shared
 * upload field puts it there as soon as it is chosen, as on the profile.
 */
export const ADD_APPLICATION_DOCUMENT = gql`
  mutation addApplicationDocument(
    $processUid: String
    $attachmentType: AttachmentType
    $title: String
    $url: String
  ) {
    addApplicationDocument(processUid: $processUid, attachmentType: $attachmentType, title: $title, url: $url) {
      ${responseGqlFields('uid')}
    }
  }
`;

export const UPLOAD_APPLICATION_DOCUMENT = gql`
  mutation uploadApplicationDocument(
    $processUid: String
    $attachmentType: AttachmentType
    $fileName: String
    $data: String
  ) {
    uploadApplicationDocument(
      processUid: $processUid
      attachmentType: $attachmentType
      fileName: $fileName
      data: $data
    ) {
      ${responseGqlFields('uid')}
    }
  }
`;

export const REMOVE_APPLICATION_DOCUMENT = gql`
  mutation removeApplicationDocument($processUid: String, $attachmentUid: String) {
    removeApplicationDocument(processUid: $processUid, attachmentUid: $attachmentUid) {
      status
      message
    }
  }
`;

export const DESK_APPLICATION_DOCUMENT = gql`
  query deskApplicationDocument($attachmentUid: String, $processUid: String) {
    deskApplicationDocument(attachmentUid: $attachmentUid, processUid: $processUid) {
      name
      mediaType
      data
    }
  }
`;

export const DESK_APPLICATIONS = gql`
  query deskApplications($waitingForMe: Boolean) {
    deskApplications(waitingForMe: $waitingForMe) {
      ${DESK_FIELDS}
    }
  }
`;

export const DESK_APPLICATION = gql`
  query deskApplication($processUid: String) {
    deskApplication(processUid: $processUid) {
      ${DESK_FIELDS}
    }
  }
`;

export const DESK_APPLICATION_HISTORY = gql`
  query deskApplicationHistory($processUid: String) {
    deskApplicationHistory(processUid: $processUid) {
      id
      actionType
      status
      actedAt
      description
      workflowStep { name sequence }
      actor { name }
    }
  }
`;

export const DESK_APPLICATION_BILLS = gql`
  query deskApplicationBills($processUid: String) {
    deskApplicationBills(processUid: $processUid) {
      ${APPLICATION_BILL_FIELDS}
    }
  }
`;

export const ACT_ON_APPLICATION = gql`
  mutation actOnApplication($processUid: String, $actionType: ActionType, $minutes: String) {
    actOnApplication(processUid: $processUid, actionType: $actionType, minutes: $minutes) {
      ${responseGqlFields('id')}
    }
  }
`;

// ------------------------------------------------------------------ the lease --

/** One registry check on a lease's tenant (BRELA, TRA), newest first. */
export interface DeskLeaseVerification {
  provider?: string;
  outcome?: string;
  externalReference?: string | null;
  evidenceReference?: string | null;
  responseSummary?: string | null;
  verifiedAt?: string;
  recordedBy?: string | null;
}

/** The agreement a lease was signed under. */
export interface DeskLeaseAgreement {
  name?: string;
  subcategory?: string | null;
  validFrom?: string;
  validTo?: string;
  signedAt?: string;
  signingMethod?: string;
  signedDocumentReference?: string;
}

/** A bill raised for a lease: what the lease terms set, and the bill itself. */
export interface DeskLeaseBill {
  uid: string;
  billType?: string;
  expectedAmount?: number;
  dueAt?: string;
  bill?: ApplicationBill | null;
}

/** The move-in record of a lease. */
export interface DeskLeaseHandover {
  handedOverAt?: string;
  handoverReference?: string;
  inspectionCondition?: string;
  meterReadings?: string;
  keysAndAccess?: string;
  inventoryReference?: string;
  tenantAcknowledgedAt?: string;
}

/** How a lease that was handed over ended, with the exit inspection. */
export interface DeskLeaseClosure {
  /** TERMINATED (before its end date) or EXPIRED (on or after it). */
  status?: string;
  closedAt?: string;
  reason?: string;
  exitCondition?: string;
  closedBy?: string | null;
}

/** One entry of a lease's own history. */
export interface DeskLeaseEvent {
  eventName?: string;
  fromStatus?: string | null;
  toStatus?: string | null;
  details?: string | null;
  occurredAt?: string;
  by?: string | null;
}

/**
 * The lease a LEASE application holds its unit with: what it still needs before
 * the route's final step can approve it, and what the caller may record. The
 * records follow the lease module's permissions, not the step's roles.
 */
export interface DeskLease {
  uid: string;
  status?: string;
  unitName?: string;
  /** INDIVIDUAL or ORGANIZATION. */
  tenantType?: string;
  tenantName?: string;
  /** Who the lease's bills go to: the tenant, or for an organisation the applicant. */
  payerName?: string | null;
  leaseStart?: string;
  leaseEnd?: string;
  monthlyRent?: number;
  securityDeposit?: number;
  billingFrequency?: string;
  bookingExpiresAt?: string;
  /** Why the lease ended before its handover; null while it can go on, and for a lease closed after it. */
  closedReason?: string | null;
  /** For an individual tenant: whether their account is NIDA-verified. Null for an organisation. */
  nidaVerified?: boolean | null;
  verifications: DeskLeaseVerification[];
  /** The checks that can be recorded for this tenant: BRELA (organisations) and TRA. */
  verificationProviders: string[];
  agreement?: DeskLeaseAgreement | null;
  bills: DeskLeaseBill[];
  /** SECURITY_DEPOSIT and INITIAL_RENT while not yet billed. */
  billsToRaise: string[];
  approvedAt?: string | null;
  approvedBy?: string | null;
  approvalReference?: string | null;
  handover?: DeskLeaseHandover | null;
  activeLeaseNumber?: string | null;
  /** How the lease ended after its handover; null while it is active, or before. */
  closure?: DeskLeaseClosure | null;
  /** What still stops the lease being approved, in the lease module's words. */
  blockers: string[];
  events: DeskLeaseEvent[];
  canVerify?: boolean;
  canSign?: boolean;
  canBill?: boolean;
  canHandover?: boolean;
  /** While approved before its term starts: the first day a handover can be recorded. */
  handoverOpensOn?: string | null;
  /** The lease is active and the caller may close it (ROLE_TERMINATE_LEASE). */
  canClose?: boolean;
}

/** A bill template a lease bill can be raised from. */
export interface DeskLeaseBillTemplate {
  uid: string;
  name?: string;
  feeName?: string | null;
  feeAmount?: number | null;
  currency?: string | null;
  vatRate?: number | null;
  discountRate?: number | null;
  withholdingRate?: number | null;
  validDays?: number | null;
}

/**
 * The units of a template's fee that come to the amount exactly, or null when none do. A bill line is its fee times a
 * quantity kept to two decimals, so the fee must divide the amount into whole hundredths (as the backend checks).
 * Worked in cents, so no floating point error creeps in.
 */
export function exactBillUnits(amount: number, feeAmount: number | null | undefined): number | null {
  if (!feeAmount || feeAmount <= 0 || !(amount > 0)) return null;
  const hundredths = Math.round(amount * 100) * 100;
  const feeCents = Math.round(feeAmount * 100);
  return hundredths % feeCents === 0 ? hundredths / feeCents / 100 : null;
}

/** The templates that can bill the amount exactly, as select options, and the names of those that cannot. */
export function billTemplateChoices(templates: DeskLeaseBillTemplate[], amount: number): {
  options: { value: string; label: string }[];
  leftOut: string[];
} {
  const options: { value: string; label: string }[] = [];
  const leftOut: string[] = [];
  for (const t of templates) {
    const units = exactBillUnits(amount, t.feeAmount);
    if (units === null) {
      leftOut.push(t.name ?? 'a template');
    } else {
      options.push({
        value: t.uid,
        label: `${t.name}: ${t.feeName ?? 'fee'} ${t.feeAmount?.toLocaleString() ?? '?'} ${t.currency ?? ''} a unit (${units.toLocaleString()} units)`,
      });
    }
  }
  return { options, leftOut };
}

/** Why no template is offered, or which ones were left out, for a bill of this amount. */
export function billTemplateNote(amount: number, leftOut: string[]): string {
  return leftOut.length
    ? ` Left out, as their fee does not divide TZS ${amount.toLocaleString()} to the cent: ${leftOut.join(', ')}.`
    : '';
}

/** How a lease agreement can be signed (the backend accepts exactly these). */
export const SIGNING_METHODS = ['Wet-ink signature', 'Electronic signature', 'Digital certificate signature'];

export const DESK_LEASE = gql`
  query deskLease($processUid: String) {
    deskLease(processUid: $processUid) {
      uid
      status
      unitName
      tenantType
      tenantName
      payerName
      leaseStart
      leaseEnd
      monthlyRent
      securityDeposit
      billingFrequency
      bookingExpiresAt
      closedReason
      nidaVerified
      verifications { provider outcome externalReference evidenceReference responseSummary verifiedAt recordedBy }
      verificationProviders
      agreement { name subcategory validFrom validTo signedAt signingMethod signedDocumentReference }
      bills {
        uid
        billType
        expectedAmount
        dueAt
        bill {
          ${APPLICATION_BILL_FIELDS}
        }
      }
      billsToRaise
      approvedAt
      approvedBy
      approvalReference
      handover {
        handedOverAt
        handoverReference
        inspectionCondition
        meterReadings
        keysAndAccess
        inventoryReference
        tenantAcknowledgedAt
      }
      activeLeaseNumber
      closure { status closedAt reason exitCondition closedBy }
      blockers
      events { eventName fromStatus toStatus details occurredAt by }
      canVerify
      canSign
      canBill
      canHandover
      handoverOpensOn
      canClose
    }
  }
`;

export const DESK_LEASE_BILL_TEMPLATES = gql`
  query deskLeaseBillTemplates {
    deskLeaseBillTemplates {
      uid
      name
      feeName
      feeAmount
      currency
      vatRate
      discountRate
      withholdingRate
      validDays
    }
  }
`;

export const LEASE_AGREEMENT_KINDS = gql`
  query allAgreementSubcategories {
    allAgreementSubcategories {
      id
      name
    }
  }
`;

export const RECORD_DESK_LEASE_VERIFICATION = gql`
  mutation recordDeskLeaseVerification($processUid: String, $input: LeaseVerificationDtoInput) {
    recordDeskLeaseVerification(processUid: $processUid, input: $input) {
      ${responseGqlFields('uid')}
    }
  }
`;

export const RECORD_DESK_LEASE_AGREEMENT = gql`
  mutation recordDeskLeaseAgreement($processUid: String, $input: DeskLeaseAgreementDtoInput) {
    recordDeskLeaseAgreement(processUid: $processUid, input: $input) {
      ${responseGqlFields('uid')}
    }
  }
`;

export const RAISE_DESK_LEASE_BILL = gql`
  mutation raiseDeskLeaseBill($processUid: String, $billType: LeaseBillType, $billTemplateUid: String) {
    raiseDeskLeaseBill(processUid: $processUid, billType: $billType, billTemplateUid: $billTemplateUid) {
      ${responseGqlFields('uid')}
    }
  }
`;

/** One bill a purchase at the sale price needs: what it charges, and the bill once raised. */
export interface DeskPurchaseBill {
  /** SECURITY_DEPOSIT or SALE_BALANCE; on hire purchase, DOWN_PAYMENT. */
  billType: string;
  expectedAmount?: number;
  bill?: ApplicationBill | null;
}

/**
 * One monthly installment of a hire purchase (V107): due the same day of the
 * month, that many months after the purchase was recorded (null until then).
 */
export interface DeskInstallment {
  number: number;
  amount: number;
  dueOn?: string | null;
  bill?: ApplicationBill | null;
}

/** An application that buys a unit at its sale price: the price it keeps, its bills, and what stops its approval. */
export interface DeskPurchase {
  unitName?: string | null;
  payerName?: string | null;
  saleAmount: number;
  securityDepositAmount?: number | null;
  balanceAmount?: number | null;
  /** On hire purchase: the down payment, billed before the approval, and the installments after it. */
  downPaymentAmount?: number | null;
  installmentMonths?: number | null;
  installments?: DeskInstallment[];
  /** The installment to bill next; null until the purchase is approved, and once all are billed. */
  nextInstallment?: number | null;
  canBillInstallment?: boolean;
  bills: DeskPurchaseBill[];
  billsToRaise: string[];
  canBill?: boolean;
  blockers: string[];
  /** The unit's latest status: AVAILABLE while it can still be sold, SOLD once the purchase is approved. */
  unitStatus?: string | null;
  /** Whether the unit is held (reserved) for this application, since it was submitted. */
  unitHeld?: boolean | null;
  /** The purchase recorded when the route's final step approved it; null until then. */
  completedPurchase?: { id: string; assignedNumber?: string; name?: string; purchasedAt?: string; purchasedAmount?: number; buyerName?: string | null } | null;
}

export const DESK_PURCHASE = gql`
  query deskPurchase($processUid: String) {
    deskPurchase(processUid: $processUid) {
      unitName
      payerName
      saleAmount
      securityDepositAmount
      balanceAmount
      downPaymentAmount
      installmentMonths
      installments {
        number
        amount
        dueOn
        bill {
          ${APPLICATION_BILL_FIELDS}
        }
      }
      nextInstallment
      canBillInstallment
      bills {
        billType
        expectedAmount
        bill {
          ${APPLICATION_BILL_FIELDS}
        }
      }
      billsToRaise
      canBill
      blockers
      unitStatus
      unitHeld
      completedPurchase { id assignedNumber name purchasedAt purchasedAmount buyerName }
    }
  }
`;

export const RAISE_DESK_PURCHASE_BILL = gql`
  mutation raiseDeskPurchaseBill($processUid: String, $billType: SaleBillType, $billTemplateUid: String) {
    raiseDeskPurchaseBill(processUid: $processUid, billType: $billType, billTemplateUid: $billTemplateUid) {
      ${responseGqlFields('saleAmount')}
    }
  }
`;

export const RECORD_DESK_LEASE_HANDOVER = gql`
  mutation recordDeskLeaseHandover($processUid: String, $input: LeaseHandoverDtoInput) {
    recordDeskLeaseHandover(processUid: $processUid, input: $input) {
      ${responseGqlFields('uid')}
    }
  }
`;

export const CLOSE_DESK_LEASE = gql`
  mutation closeDeskLease($processUid: String, $input: LeaseCloseDtoInput) {
    closeDeskLease(processUid: $processUid, input: $input) {
      ${responseGqlFields('uid')}
    }
  }
`;

/** What each action is called on its button. */
const ACTION_LABELS: Record<string, string> = {
  FORWARD: 'Forward',
  BACK: 'Send back',
  APPROVE: 'Approve',
  CLOSE: 'Close',
  SUBMIT: 'Submit',
  REVIEW: 'Mark reviewed',
  REJECT: 'Reject',
  CANCEL: 'Cancel application',
  COMPLETE: 'Complete',
  NOTIFY: 'Notify',
};

export const actionLabel = (action?: string): string =>
  action ? (ACTION_LABELS[action] ?? action.charAt(0) + action.slice(1).toLowerCase()) : '';

/** Actions that end or turn back a case, shown in red. */
export const isNegativeAction = (action: string): boolean => ['BACK', 'REJECT', 'CANCEL'].includes(action);

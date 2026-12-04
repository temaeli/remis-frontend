import { gql } from '@apollo/client/core';
import { responseGqlFields } from '@shared/fetch/graphql.constants';
import { APPLICATION_BILL_FIELDS } from '@routes/portal/applications/portal-application.shared';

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
    completedPurchase?: { id: string; assignedNumber?: string; name?: string; purchasedAt?: string; purchasedAmount?: number } | null;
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
    completedPurchase { id assignedNumber name purchasedAt purchasedAmount }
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

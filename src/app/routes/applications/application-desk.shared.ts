import { gql } from '@apollo/client/core';
import { responseGqlFields } from '@shared/fetch/graphql.constants';

/** One application as staff see it: the case, where it stands, and what you may do. */
export interface DeskApplication {
  application: {
    id: string;
    assignedNumber?: string;
    description?: string;
    appliedAt?: string;
    workflowDefinition?: { id: string; name?: string; applicationType?: string };
    linkedUnits?: { id: string; name?: string; assignedNumber?: string }[];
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
}

/** One action in an application's history. */
export interface DeskHistoryEntry {
  id: string;
  actionType?: string;
  status?: string;
  actedAt?: string;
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
    linkedUnits { id name assignedNumber }
  }
  applicantName
  currentStep { id name sequence }
  finished
  lastAction { actionType status actedAt }
  mine
  actions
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
      workflowStep { name sequence }
      actor { name }
    }
  }
`;

export const DESK_APPLICATION_BILLS = gql`
  query deskApplicationBills($processUid: String) {
    deskApplicationBills(processUid: $processUid) {
      uid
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
      }
    }
  }
`;

export const ACT_ON_APPLICATION = gql`
  mutation actOnApplication($processUid: String, $actionType: ActionType) {
    actOnApplication(processUid: $processUid, actionType: $actionType) {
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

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

const DONE = ['APPROVED', 'COMPLETED', 'CERTIFICATE_ISSUED'];
const REFUSED = ['REJECTED', 'CANCELLED', 'FAILED', 'EXPIRED'];
const WAITING_ON_APPLICANT = ['RETURNED', 'NEEDS_CORRECTION', 'WAITING_FOR_PAYMENT'];

/** Green when done, red when refused, amber while waiting on the applicant, blue otherwise. */
export const statusClass = (status?: string): string =>
  DONE.includes(status ?? '')
    ? 'text-success'
    : REFUSED.includes(status ?? '')
      ? 'text-danger'
      : WAITING_ON_APPLICANT.includes(status ?? '')
        ? 'text-amber-600'
        : 'text-blue-600';

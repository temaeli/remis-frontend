import { gql } from '@apollo/client/core';
import { Subject } from 'rxjs';

import { ContentParameter } from '@shared/components/view-component/view-interface';

/**
 * Where an inspection stands, and how it got there — `inspections_statuses`.
 *
 * Nobody picks a status here: each step on the Steps tab (Plan, Start, Submit
 * report, Approve / Return / Reject) moves it. This tab is the read-only
 * history: each step, when, and who took it. Ported from NEMC-MP.
 */

/** Notifies the History tab that the inspection moved. */
export const inspectionStatus$ = new Subject<unknown>();

const statusGqlFields = `
  uid
  status
  since
  actor {
    id
    name
  }
`;

export const INSPECTION_STATUSES = gql`
  query inspectionStatusesByInspection($inspectionUid: String) {
    inspectionStatusesByInspection(inspectionUid: $inspectionUid) {
      ${statusGqlFields}
    }
  }
`;

const VIEW_PERMISSIONS = ['ROLE_VIEW_ALL_INSPECTION_STATUS', 'ROLE_VIEW_INSPECTION_STATUS'];

/** What each status means, as the user reads it. */
const STATUS_LABELS: Record<string, string> = {
  CREATED: 'Created',
  PLANNED: 'Planned — team and schedule set',
  IN_PROGRESS: 'In progress — being inspected',
  SUBMITTED: 'Submitted — report in, awaiting review',
  RETURNED: 'Returned — sent back for more work',
  APPROVED: 'Approved',
  REJECTED: 'Rejected',
  COMPLETED: 'Completed',
  CANCELLED: 'Cancelled',
};

export const inspectionStatusLabel = (status?: string): string =>
  (status && STATUS_LABELS[status]) ||
  (status ?? '').replace(/_/g, ' ').toLowerCase().replace(/^\w/, (c) => c.toUpperCase());

interface StatusRow {
  status?: string;
  actor?: { name?: string } | null;
}

/** The History tab of an inspection's page, newest first. Nothing until the inspection is saved. */
export const inspectionStatusPanels = (inspectionUid?: string): ContentParameter[] =>
  inspectionUid
    ? [
        {
          type: 'table',
          name: 'History',
          label: 'History',
          icon: 'history',
          permissions: VIEW_PERMISSIONS,
          keyColumns: [
            'index',
            {
              field: 'status',
              header: 'Status',
              valueFn: (row: StatusRow) => inspectionStatusLabel(row?.status),
            },
            { field: 'since', header: 'Since' },
            { field: 'actor', header: 'By', valueFn: (row: StatusRow) => row?.actor?.name ?? '' },
          ],
          reloadActions$: [inspectionStatus$],
          fetchParameter: { query: INSPECTION_STATUSES, variables: { inspectionUid } },
        },
      ]
    : [];

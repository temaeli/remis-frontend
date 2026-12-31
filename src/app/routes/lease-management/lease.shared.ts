import { gql } from '@apollo/client/core';
import { downloadCsv, sum, todayIso, tzs } from '@shared/utils/report.helpers';

export { downloadCsv, sum, todayIso, tzs };

/**
 * The Lease Management module's documents and helpers (local change). Everything here is read from the backend's
 * lease management queries, which need ROLE_VIEW_HOUSE_LEASE_MODULE. A lease applied for through the portal or the
 * desk is worked on at its application's page, the same page the Applications module opens.
 */

/** One lease application, from the booking to the end of the lease. */
export interface LeaseRow {
  id: string;
  status: string;
  /** IN_PROGRESS, ACTIVE, ENDED or NOT_PROCEEDED. */
  stage: string;
  tenantType?: string | null;
  tenantName?: string | null;
  tenantEmail?: string | null;
  tenantPhone?: string | null;
  unitId?: string | null;
  unitName?: string | null;
  buildingName?: string | null;
  projectName?: string | null;
  intendedUse?: string | null;
  leaseStart?: string | null;
  leaseEnd?: string | null;
  monthlyRent?: number | null;
  securityDeposit?: number | null;
  escalationPercent?: number | null;
  billingFrequency?: string | null;
  bookedAt?: string | null;
  approvedAt?: string | null;
  handedOverAt?: string | null;
  closedAt?: string | null;
  closeReason?: string | null;
  leaseNumber?: string | null;
  applicationId?: string | null;
  applicationNumber?: string | null;
  rentPeriods: number;
  rentPeriodsPaid: number;
  termRent: number;
  rentPaid: number;
  rentBalance: number;
  paymentsOverdue: number;
  overdueAmount: number;
  nextRentLabel?: string | null;
  nextRentDueOn?: string | null;
  nextRentAmount?: number | null;
  depositPaid?: boolean | null;
  initialRentPaid?: boolean | null;
}

const LEASE_ROW_FIELDS = `
  id status stage tenantType tenantName tenantEmail tenantPhone unitId unitName buildingName projectName intendedUse
  leaseStart leaseEnd monthlyRent securityDeposit escalationPercent billingFrequency bookedAt approvedAt handedOverAt
  closedAt closeReason leaseNumber applicationId applicationNumber rentPeriods rentPeriodsPaid termRent rentPaid
  rentBalance paymentsOverdue overdueAmount nextRentLabel nextRentDueOn nextRentAmount depositPaid initialRentPaid
`;

export const LEASE_MANAGEMENT_LEASES = gql`
  query leaseManagementLeases {
    leaseManagementLeases { ${LEASE_ROW_FIELDS} }
  }
`;

/** One billing period of a lease's term. */
export interface LeaseRentPeriod {
  number: number;
  label?: string | null;
  periodStart: string;
  periodEnd: string;
  months: number;
  dueOn: string;
  amount: number;
  billType?: string | null;
  billNumber?: string | null;
  paid?: boolean | null;
  /** PAID, OVERDUE, BILLED, NOT_BILLED, PLANNED or CANCELLED. */
  status: string;
}

/** One bill raised for a lease. */
export interface LeaseBillRow {
  leaseId: string;
  applicationNumber?: string | null;
  tenantName?: string | null;
  unitName?: string | null;
  projectName?: string | null;
  billType?: string | null;
  label?: string | null;
  periodStart?: string | null;
  periodEnd?: string | null;
  dueAt?: string | null;
  expectedAmount?: number | null;
  billNumber?: string | null;
  billedAmount?: number | null;
  raisedAt?: string | null;
  paid?: boolean | null;
}

const LEASE_BILL_FIELDS = `
  leaseId applicationNumber tenantName unitName projectName billType label periodStart periodEnd dueAt expectedAmount
  billNumber billedAmount raisedAt paid
`;

export interface LeaseSchedule {
  lease: LeaseRow;
  periods: LeaseRentPeriod[];
  bills: LeaseBillRow[];
}

export const LEASE_MANAGEMENT_SCHEDULE = gql`
  query leaseManagementSchedule($leaseUid: String) {
    leaseManagementSchedule(leaseUid: $leaseUid) {
      lease { ${LEASE_ROW_FIELDS} }
      periods { number label periodStart periodEnd months dueOn amount billType billNumber paid status }
      bills { ${LEASE_BILL_FIELDS} }
    }
  }
`;

/** A unit that can be let, with its rent setting, status and current lease. */
export interface LeaseUnit {
  id: string;
  name?: string | null;
  assignedNumber?: string | null;
  unitType?: string | null;
  buildingName?: string | null;
  projectName?: string | null;
  status?: string | null;
  offerType?: string | null;
  monthlyLeaseAmount?: number | null;
  leaseId?: string | null;
  leaseStatus?: string | null;
  tenantName?: string | null;
  leaseEnd?: string | null;
  monthlyRent?: number | null;
}

export const LEASE_MANAGEMENT_UNITS = gql`
  query leaseManagementUnits {
    leaseManagementUnits {
      id name assignedNumber unitType buildingName projectName status offerType monthlyLeaseAmount
      leaseId leaseStatus tenantName leaseEnd monthlyRent
    }
  }
`;

export interface LeaseStatusCount {
  stage: string;
  status: string;
  leases: number;
  monthlyRent: number;
}

export const LEASE_REPORT_BY_STATUS = gql`
  query leaseReportByStatus {
    leaseReportByStatus { stage status leases monthlyRent }
  }
`;

export const LEASE_REPORT_BILLS = gql`
  query leaseReportBills {
    leaseReportBills { ${LEASE_BILL_FIELDS} }
  }
`;

export interface LeaseArrear {
  leaseId: string;
  leaseStatus?: string | null;
  tenantName?: string | null;
  tenantPhone?: string | null;
  tenantEmail?: string | null;
  unitName?: string | null;
  projectName?: string | null;
  /** RENT, or the bill's type. */
  kind: string;
  label?: string | null;
  periodStart?: string | null;
  periodEnd?: string | null;
  dueOn: string;
  amount: number;
  billNumber?: string | null;
  billed?: boolean | null;
  daysOverdue: number;
}

export const LEASE_REPORT_ARREARS = gql`
  query leaseReportArrears($asOf: LocalDate) {
    leaseReportArrears(asOf: $asOf) {
      leaseId leaseStatus tenantName tenantPhone tenantEmail unitName projectName kind label periodStart periodEnd
      dueOn amount billNumber billed daysOverdue
    }
  }
`;

export interface LeaseProjectSummary {
  projectName: string;
  unitsForLease: number;
  leasesInProgress: number;
  activeLeases: number;
  endedLeases: number;
  monthlyRentRoll: number;
  rentCollected: number;
  rentBalance: number;
  paymentsOverdue: number;
  overdueAmount: number;
}

export const LEASE_REPORT_BY_PROJECT = gql`
  query leaseReportByProject {
    leaseReportByProject {
      projectName unitsForLease leasesInProgress activeLeases endedLeases monthlyRentRoll rentCollected rentBalance
      paymentsOverdue overdueAmount
    }
  }
`;

// ------------------------------------------------------------------ helpers --

const LABELS: Record<string, string> = {
  IN_PROGRESS: 'In progress',
  ACTIVE: 'Active',
  ENDED: 'Ended',
  NOT_PROCEEDED: 'Not proceeded',
  BOOKED: 'Booked',
  DOCUMENTS_PENDING: 'Documents pending',
  PENDING_APPROVAL: 'Pending approval',
  APPROVED: 'Approved',
  RENEWED: 'Renewed',
  EXPIRED: 'Expired',
  TERMINATED: 'Terminated',
  REJECTED: 'Rejected',
  CANCELLED: 'Cancelled',
  INDIVIDUAL: 'Individual',
  ORGANIZATION: 'Organisation',
  MONTHLY: 'Monthly',
  QUARTERLY: 'Quarterly',
  SEMI_ANNUAL: 'Semi-annual',
  ANNUAL: 'Annual',
  SECURITY_DEPOSIT: 'Security deposit',
  INITIAL_RENT: 'Initial rent',
  RECURRING_RENT: 'Rent',
  COMPLIANCE_FEE: 'Compliance fee',
  RENT: 'Rent',
  PAID: 'Paid',
  OVERDUE: 'Overdue',
  BILLED: 'Billed',
  NOT_BILLED: 'Not billed yet',
  PLANNED: 'Planned',
  NORMAL_LEASE: 'Normal lease',
  AVAILABLE: 'Available',
  RESERVED: 'Reserved',
  OCCUPIED: 'Occupied',
  SOLD: 'Sold',
  UNDER_MAINTENANCE: 'Under maintenance',
};

/** "PENDING_APPROVAL" → "Pending approval". */
export const leaseLabel = (value?: string | null): string =>
  !value ? '' : (LABELS[value] ?? value.charAt(0) + value.slice(1).toLowerCase().replace(/_/g, ' '));

const CLASSES: Record<string, string> = {
  IN_PROGRESS: 'bg-amber-100 text-amber-800',
  ACTIVE: 'bg-green-100 text-green-800',
  ENDED: 'bg-gray-200 text-gray-800',
  NOT_PROCEEDED: 'bg-red-100 text-red-800',
  PAID: 'bg-green-100 text-green-800',
  OVERDUE: 'bg-red-100 text-red-800',
  BILLED: 'bg-amber-100 text-amber-800',
  NOT_BILLED: 'bg-gray-100 text-gray-700',
  PLANNED: 'bg-blue-50 text-blue-800',
  CANCELLED: 'bg-gray-100 text-gray-500 line-through',
};

/** The badge colours of a lease stage or a rent period's status. */
export const leaseClass = (value?: string | null): string => CLASSES[value ?? ''] ?? 'bg-gray-100 text-gray-700';

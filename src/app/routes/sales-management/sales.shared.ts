import { gql } from '@apollo/client/core';
import {
  HIRE_PURCHASE_SCHEDULE_FIELDS,
  HirePurchaseSchedule,
} from '@shared/components/hire-purchase-schedule/hire-purchase-schedule.component';
import { downloadCsv, sum, todayIso, tzs } from '@shared/utils/report.helpers';

export { downloadCsv, sum, todayIso, tzs };

/**
 * The Sales Management module's documents and helpers (local change). Everything here is read from the backend's
 * sales queries, which need ROLE_VIEW_HOUSE_SALES_MODULE. The sale itself is worked on at the application's page,
 * the same page the Applications module opens.
 */

/** The permission the module, its tile and its queries need. */
export const SALES_MODULE_PERMISSIONS = ['ROLE_VIEW_HOUSE_SALES_MODULE'];

/** One submitted application to buy a unit, outright or on hire purchase. */
export interface SaleApplication {
  id: string;
  assignedNumber?: string | null;
  applicationType?: string | null;
  /** OUTRIGHT or HIRE_PURCHASE. */
  saleKind: string;
  serviceName?: string | null;
  status?: string | null;
  /** IN_PROGRESS, SOLD or REJECTED. */
  stage: string;
  customerName?: string | null;
  customerEmail?: string | null;
  customerPhone?: string | null;
  unitId?: string | null;
  unitName?: string | null;
  buildingName?: string | null;
  projectName?: string | null;
  submittedAt?: string | null;
  saleAmount?: number | null;
  securityDepositAmount?: number | null;
  downPaymentAmount?: number | null;
  installmentMonths?: number | null;
  installmentAmount?: number | null;
  purchaseNumber?: string | null;
  purchasedAt?: string | null;
  payments: number;
  paymentsPaid: number;
  paidAmount: number;
  outstandingAmount: number;
  paymentsOverdue: number;
  overdueAmount: number;
  nextPaymentLabel?: string | null;
  nextPaymentAmount?: number | null;
  nextPaymentDueOn?: string | null;
}

const SALE_APPLICATION_FIELDS = `
  id assignedNumber applicationType saleKind serviceName status stage
  customerName customerEmail customerPhone unitId unitName buildingName projectName submittedAt
  saleAmount securityDepositAmount downPaymentAmount installmentMonths installmentAmount purchaseNumber purchasedAt
  payments paymentsPaid paidAmount outstandingAmount paymentsOverdue overdueAmount
  nextPaymentLabel nextPaymentAmount nextPaymentDueOn
`;

export const SALES_APPLICATIONS = gql`
  query salesApplications {
    salesApplications { ${SALE_APPLICATION_FIELDS} }
  }
`;

export interface SaleSchedule {
  application: SaleApplication;
  schedule: HirePurchaseSchedule;
}

export const SALES_SCHEDULE = gql`
  query salesSchedule($processUid: String) {
    salesSchedule(processUid: $processUid) {
      application { ${SALE_APPLICATION_FIELDS} }
      schedule { ${HIRE_PURCHASE_SCHEDULE_FIELDS} }
    }
  }
`;

/** A unit that can be sold, with its setting, fees and who is buying it. */
export interface SaleUnit {
  id: string;
  name?: string | null;
  assignedNumber?: string | null;
  unitType?: string | null;
  buildingName?: string | null;
  projectName?: string | null;
  status?: string | null;
  offerType?: string | null;
  saleAmount?: number | null;
  securityDepositAmount?: number | null;
  monthlyLeaseAmount?: number | null;
  fees?: { id: string; name?: string | null; amount?: number | null; downPaymentPercent?: number | null }[];
  applicationId?: string | null;
  applicationNumber?: string | null;
  customerName?: string | null;
  saleStage?: string | null;
}

export const SALES_UNITS = gql`
  query salesUnits {
    salesUnits {
      id name assignedNumber unitType buildingName projectName status offerType
      saleAmount securityDepositAmount monthlyLeaseAmount
      fees { id name amount downPaymentPercent }
      applicationId applicationNumber customerName saleStage
    }
  }
`;

export interface SaleStatusCount {
  saleKind: string;
  stage: string;
  status: string;
  applications: number;
  saleAmount: number;
}

export const SALES_REPORT_BY_STATUS = gql`
  query salesReportByStatus {
    salesReportByStatus { saleKind stage status applications saleAmount }
  }
`;

export interface SaleBillRow {
  applicationId: string;
  applicationNumber?: string | null;
  customerName?: string | null;
  unitName?: string | null;
  projectName?: string | null;
  saleKind: string;
  billType: string;
  label?: string | null;
  installmentNumber?: number | null;
  dueOn?: string | null;
  expectedAmount: number;
  billNumber?: string | null;
  billedAmount?: number | null;
  raisedAt?: string | null;
  paid?: boolean | null;
}

export const SALES_REPORT_BILLS = gql`
  query salesReportBills {
    salesReportBills {
      applicationId applicationNumber customerName unitName projectName saleKind billType label installmentNumber
      dueOn expectedAmount billNumber billedAmount raisedAt paid
    }
  }
`;

export interface SaleArrear {
  applicationId: string;
  applicationNumber?: string | null;
  customerName?: string | null;
  customerPhone?: string | null;
  customerEmail?: string | null;
  unitName?: string | null;
  projectName?: string | null;
  installmentNumber: number;
  label?: string | null;
  dueOn: string;
  amount: number;
  billNumber?: string | null;
  billed?: boolean | null;
  daysOverdue: number;
}

export const SALES_REPORT_ARREARS = gql`
  query salesReportArrears($asOf: LocalDate) {
    salesReportArrears(asOf: $asOf) {
      applicationId applicationNumber customerName customerPhone customerEmail unitName projectName
      installmentNumber label dueOn amount billNumber billed daysOverdue
    }
  }
`;

export interface SaleProjectSummary {
  projectName: string;
  unitsOnSale: number;
  applicationsInProgress: number;
  unitsSold: number;
  soldOutright: number;
  soldOnHirePurchase: number;
  salesValue: number;
  collectedAmount: number;
  outstandingAmount: number;
  installmentsOverdue: number;
  overdueAmount: number;
}

export const SALES_REPORT_BY_PROJECT = gql`
  query salesReportByProject {
    salesReportByProject {
      projectName unitsOnSale applicationsInProgress unitsSold soldOutright soldOnHirePurchase
      salesValue collectedAmount outstandingAmount installmentsOverdue overdueAmount
    }
  }
`;

// ------------------------------------------------------------------ helpers --

const LABELS: Record<string, string> = {
  OUTRIGHT: 'Outright',
  HIRE_PURCHASE: 'Hire purchase',
  IN_PROGRESS: 'In progress',
  SOLD: 'Sold',
  REJECTED: 'Rejected',
  SUBMITTED: 'Submitted',
  APPROVED: 'Approved',
  DRAFT: 'Draft',
  SECURITY_DEPOSIT: 'Security deposit',
  SALE_BALANCE: 'Balance',
  DOWN_PAYMENT: 'Down payment',
  INSTALLMENT: 'Installment',
  FOR_SALE: 'For sale',
  HIRE_PURCHASE_LEASE: 'Hire purchase lease',
  NORMAL_LEASE: 'Normal lease',
  AVAILABLE: 'Available',
  RESERVED: 'Reserved',
  OCCUPIED: 'Occupied',
  UNDER_MAINTENANCE: 'Under maintenance',
};

/** "HIRE_PURCHASE" → "Hire purchase". */
export const saleLabel = (value?: string | null): string =>
  !value ? '' : (LABELS[value] ?? value.charAt(0) + value.slice(1).toLowerCase().replace(/_/g, ' '));

const STAGE_CLASS: Record<string, string> = {
  IN_PROGRESS: 'bg-amber-100 text-amber-800',
  SOLD: 'bg-green-100 text-green-800',
  REJECTED: 'bg-red-100 text-red-800',
};

export const stageClass = (stage?: string | null): string => STAGE_CLASS[stage ?? ''] ?? 'bg-gray-100 text-gray-700';

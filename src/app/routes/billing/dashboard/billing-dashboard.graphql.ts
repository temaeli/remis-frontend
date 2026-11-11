import { gql } from '@apollo/client/core';
import { responseGqlFields } from '@shared/fetch/graphql.constants';

export { BILL_ITEMS_REPORT_PERMISSIONS } from '../bill-items-report.graphql';

/**
 * The most rows one call of the report returns. The backend caps `size` at
 * this (BillItemsReportQuery.MAX_SIZE), so a larger window is read in pages.
 */
export const REPORT_MAX_PAGE_SIZE = 500;

/**
 * The bill items report again, asking only for what the dashboard counts.
 *
 * Kept apart from `BILL_ITEMS_REPORT` so the report screen's columns and the
 * dashboard's arithmetic can change without touching each other. Same query,
 * same permission (ROLE_VIEW_BILL_ITEMS_REPORT), same zero-based paging.
 */
export const BILLING_DASHBOARD_REPORT = gql`
  query billItemsReport($filter: BillItemsReportFilterInput, $page: Int, $size: Int) {
    billItemsReport(filter: $filter, page: $page, size: $size) {
      ${responseGqlFields(`
        page
        size
        hasNext
        rows {
          billItemUid
          billItemAmount
          finalBillItemAmount
          finalBillItemEqvAmount
          currencyCode
          exchangeRate
          billDetailUid
          billId
          billName
          billAmount
          billEqvAmount
          billCreatedAt
          generatedAt
          expiredAt
          status
          controlNumber
          billExpiryDate
          paymentTransactionUid
          trxId
          payRefId
          trxDate
          paidAmount
          paidAmountTzs
          payerName
        }
      `)}
    }
  }
`;

/** One row of the report as the dashboard reads it: a bill item beside its bill and one payment. */
export interface BillingReportRow {
  billItemUid?: string | null;
  billItemAmount?: number | null;
  finalBillItemAmount?: number | null;
  finalBillItemEqvAmount?: number | null;
  currencyCode?: string | null;
  exchangeRate?: number | null;
  billDetailUid?: string | null;
  billId?: string | null;
  billName?: string | null;
  billAmount?: number | null;
  billEqvAmount?: number | null;
  billCreatedAt?: string | null;
  generatedAt?: string | null;
  expiredAt?: string | null;
  /** The latest status of the bill's header. */
  status?: string | null;
  controlNumber?: string | null;
  billExpiryDate?: string | null;
  paymentTransactionUid?: string | null;
  trxId?: string | null;
  payRefId?: string | null;
  trxDate?: string | null;
  paidAmount?: number | null;
  paidAmountTzs?: number | null;
  payerName?: string | null;
}

/** One page of the report, as `FetchService.fetch` hands it back (the response's `data`). */
export interface BillingReportPage {
  page: number;
  size: number;
  hasNext: boolean;
  rows: BillingReportRow[];
}

import { gql } from '@apollo/client/core';
import { DocumentNode } from 'graphql';
import { MODULE_DASHBOARD_FIELDS } from './module-dashboard.types';

/** Each module's dashboard query (backend ModuleDashboardController), behind that module's permission. */
export const MODULE_DASHBOARD_QUERIES = {
  billing: gql`query billingDashboard { billingDashboard { ${MODULE_DASHBOARD_FIELDS} } }`,
  projects: gql`query projectDashboard { projectDashboard { ${MODULE_DASHBOARD_FIELDS} } }`,
  units: gql`query unitDashboard { unitDashboard { ${MODULE_DASHBOARD_FIELDS} } }`,
  assets: gql`query assetDashboard { assetDashboard { ${MODULE_DASHBOARD_FIELDS} } }`,
  agreements: gql`query agreementDashboard { agreementDashboard { ${MODULE_DASHBOARD_FIELDS} } }`,
  workflow: gql`query workflowDashboard { workflowDashboard { ${MODULE_DASHBOARD_FIELDS} } }`,
  applications: gql`query applicationDashboard { applicationDashboard { ${MODULE_DASHBOARD_FIELDS} } }`,
} satisfies Record<string, DocumentNode>;

export type DashboardModule = keyof typeof MODULE_DASHBOARD_QUERIES;

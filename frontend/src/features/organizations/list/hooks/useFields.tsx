import { useMemo } from "react";

import { GridFieldDefinition } from "@swo/design-system/grid";
import { getStatusLabel } from "@swo/mp-status-chip";

import { useFixedT } from "~shared/hooks/useFixedT";

import {
  dropFromRequest,
  MOCK_BILLING_STATUSES,
  MOCK_CLOUD_PROVIDERS,
  MOCK_DATASOURCE_STATES,
  MOCK_FILTER_FIELDS,
} from "../mockFilterFields";

export function useFields() {
  const tFields = useFixedT("shared:grid:fields");
  // The mock fields mirror the dashboard sidebar, so they reuse its labels.
  const tDashboardFilters = useFixedT("dashboard:filters");
  const tBilling = useFixedT("dashboard:filters:billing");
  const tProvider = useFixedT("dashboard:filters:provider");
  const tDatasources = useFixedT("dashboard:filters:datasourceState");

  return useMemo(
    (): GridFieldDefinition[] => [
      {
        title: tFields("id"),
        name: "id",
      },
      { title: tFields("name"), name: "name" },
      { title: tFields("currency"), name: "currency" },
      { title: tFields("billingCurrency"), name: "billing_currency" },
      { title: tFields("operationsAdditionalId"), name: "operations_external_id" },
      { title: tFields("linkedOrganizationId"), name: "linked_organization_id" },
      { title: tFields("client_name"), name: "client.name" },
      { title: tFields("client_id"), name: "client.id" },
      { title: tFields("client_external_id"), name: "client.external_id" },
      {
        title: tFields("created_at"),
        name: "events.created.at",
        type: "date",
      },
      {
        title: tFields("terminated_at"),
        name: "events.terminated.at",
        type: "date",
      },
      {
        title: tFields("deleted_at"),
        name: "events.deleted.at",
        type: "date",
      },
      {
        title: tFields("updated_at"),
        name: "events.updated.at",
        type: "date",
      },
      {
        name: "status",
        title: tFields("status"),
        type: "list",
        options: [
          { value: "active", label: getStatusLabel("Active") },
          { value: "terminated", label: getStatusLabel("Terminated") },
          { value: "deleted", label: getStatusLabel("Deleted") },
        ],
      },
      {
        name: MOCK_FILTER_FIELDS.billingStatus,
        title: tDashboardFilters("mockField", { field: tDashboardFilters("billingStatus") }),
        type: "list",
        options: MOCK_BILLING_STATUSES.map((value) => ({ value, label: tBilling(value) })),
        allowedOperations: ["Filter"],
        transformFilterOperation: dropFromRequest,
      },
      {
        name: MOCK_FILTER_FIELDS.cloudProvider,
        title: tDashboardFilters("mockField", { field: tDashboardFilters("cloudProvider") }),
        type: "list",
        options: MOCK_CLOUD_PROVIDERS.map((value) => ({ value, label: tProvider(value) })),
        allowedOperations: ["Filter"],
        transformFilterOperation: dropFromRequest,
      },
      {
        name: MOCK_FILTER_FIELDS.datasources,
        title: tDashboardFilters("mockField", { field: tDashboardFilters("datasources") }),
        type: "list",
        options: MOCK_DATASOURCE_STATES.map((value) => ({ value, label: tDatasources(value) })),
        allowedOperations: ["Filter"],
        transformFilterOperation: dropFromRequest,
      },
    ],
    [tFields, tDashboardFilters, tBilling, tProvider, tDatasources],
  );
}

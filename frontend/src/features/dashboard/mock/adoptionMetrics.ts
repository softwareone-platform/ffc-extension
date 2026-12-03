import {
  AdoptionMetrics,
  BILLING_STATUSES,
  CLOUD_PROVIDERS,
  ORGANISATION_STATUSES,
} from "../api/model";
import { DashboardFilters } from "../components/DashboardFiltersContext";
import {
  billingStatusAt,
  createdBy,
  datasourcesOf,
  filterOrganizations,
  happenedBy,
  LATEST_MONTH,
  monthlyRows,
  pickedProviders,
  pickedStatuses,
  picksOrAll,
  spendIn,
  statusAt,
  zeroes,
} from "./organizations";

const TOP_SPEND_COUNT = 10;

export function buildAdoptionMetrics(filters: DashboardFilters): AdoptionMetrics {
  const organizations = filterOrganizations(filters);
  const providers = pickedProviders(filters);
  const statuses = pickedStatuses(filters);
  const billingStatuses = picksOrAll(filters.billingStatuses, BILLING_STATUSES);

  const byStatus = zeroes(ORGANISATION_STATUSES);
  const byBilling = zeroes(BILLING_STATUSES);
  for (const organization of organizations) {
    byStatus[organization.status] += 1;
    byBilling[organization.billingStatus] += 1;
  }

  // Past months count every organization that had a picked status or plan then, whatever it
  // has today, so each chart's last month equals the tiles above it.
  const anyStatus = filterOrganizations(filters, "statuses");
  const anyBilling = filterOrganizations(filters, "billingStatuses");

  const connected = organizations.filter(
    (organization) => datasourcesOf(organization, providers).length > 0,
  );

  return {
    organizationsOverview: {
      total: organizations.length,
      ...byStatus,
      statusDistribution: [
        { category: "Active", value: byStatus.active },
        { category: "Terminated", value: byStatus.terminated },
        { category: "Deleted", value: byStatus.deleted },
      ],
      byStatus: monthlyRows((end) => {
        const row = zeroes(ORGANISATION_STATUSES);
        for (const organization of createdBy(anyStatus, end)) {
          const status = statusAt(organization, end);
          if (statuses.includes(status)) row[status] += 1;
        }
        return row;
      }),
    },
    datasources: {
      datasourceCount: organizations.reduce(
        (sum, organization) => sum + datasourcesOf(organization, providers).length,
        0,
      ),
      orgsWithDatasources: connected.length,
      orgsWithoutDatasources: organizations.length - connected.length,
      byProvider: monthlyRows((end) => {
        const row = zeroes(CLOUD_PROVIDERS);
        for (const organization of organizations) {
          for (const source of datasourcesOf(organization, providers)) {
            if (happenedBy(source.connectedAt, end)) row[source.provider] += 1;
          }
        }
        return row;
      }).map(({ month, ...row }) => ({ period: month, ...row })),
    },
    adoptionFunnel: monthlyRows((end) => {
      const created = createdBy(organizations, end);
      const reached = (at: string | null) => happenedBy(at, end);
      return {
        created: created.length,
        connected: created.filter((organization) =>
          datasourcesOf(organization, providers).some((source) => reached(source.connectedAt)),
        ).length,
        dataAvailable: created.filter((organization) => reached(organization.dataAvailableAt))
          .length,
        active: created.filter((organization) => reached(organization.usageStartedAt)).length,
      };
    }),
    organizationsWithoutDatasources: organizations
      .filter(
        (organization) => organization.status === "active" && organization.datasources.length === 0,
      )
      .map(({ id, name, createdAt, billingStatus }) => ({
        id,
        organizationName: name,
        createdAt,
        billingStatus,
      })),
    topOrganizationsBySpend: organizations
      .map((organization) => ({
        id: organization.id,
        organizationName: organization.name,
        status: organization.status,
        monthlySpend: spendIn(organization, LATEST_MONTH, providers),
      }))
      .filter((row) => row.monthlySpend > 0)
      .sort((a, b) => b.monthlySpend - a.monthlySpend)
      .slice(0, TOP_SPEND_COUNT),
    trialVsPaid: {
      ...byBilling,
      distribution: [
        { category: "Paid", value: byBilling.paid },
        { category: "Trial", value: byBilling.trial },
      ],
      monthlyTrend: monthlyRows((end) => {
        const row = zeroes(BILLING_STATUSES);
        for (const organization of createdBy(anyBilling, end)) {
          const billingStatus = billingStatusAt(organization, end);
          if (billingStatuses.includes(billingStatus)) row[billingStatus] += 1;
        }
        return row;
      }),
    },
  };
}

import { CLOUD_PROVIDERS, ConsumptionMetrics } from "../api/model";
import { DashboardFilters } from "../components/DashboardFiltersContext";
import {
  createdBy,
  datasourcesOf,
  filterOrganizations,
  happenedBy,
  LATEST_MONTH,
  monthlyRows,
  percent,
  pickedProviders,
  spendIn,
  zeroes,
} from "./organizations";

const TOP_ORGANIZATIONS_COUNT = 10;

const PROVIDER_LABELS = { azure: "Azure", aws: "AWS", gcp: "GCP" } as const;

export function buildConsumptionMetrics(filters: DashboardFilters): ConsumptionMetrics {
  const organizations = filterOrganizations(filters);
  const providers = pickedProviders(filters);

  // A provider that is not picked stays in each row as 0, so the chart keeps its series.
  const providerTrend = monthlyRows((_end, month) => {
    const row = zeroes(CLOUD_PROVIDERS);
    for (const provider of providers) {
      row[provider] = organizations.reduce(
        (sum, organization) => sum + spendIn(organization, month, [provider]),
        0,
      );
    }
    return row;
  });
  const spendTrend = providerTrend.map(({ month, ...row }) => ({
    month,
    spend: CLOUD_PROVIDERS.reduce((sum, provider) => sum + Number(row[provider]), 0),
  }));
  const currentMonth = spendTrend.at(-1)?.spend ?? 0;
  const previousMonth = spendTrend.at(-2)?.spend ?? 0;
  const latest = providerTrend.at(-1);

  const total = organizations.length;
  const withDatasources = organizations.filter(
    (organization) => datasourcesOf(organization, providers).length > 0,
  ).length;
  const withConsumption = organizations.filter(
    (organization) => organization.dataAvailableAt !== null,
  ).length;
  const withUsage = organizations.filter(
    (organization) => organization.usageStartedAt !== null,
  ).length;

  return {
    monthlySpend: {
      currentMonth,
      previousMonth,
      monthOverMonthChange:
        previousMonth === 0
          ? 0
          : Math.round(((currentMonth - previousMonth) / previousMonth) * 1000) / 10,
    },
    coverage: {
      consumptionCoverage: percent(withConsumption, total),
      datasourceCoverage: percent(withDatasources, total),
      usageCoverage: percent(withUsage, total),
    },
    spendTrend,
    usageCoverageTrend: monthlyRows((end) => {
      const created = createdBy(organizations, end);
      const using = created.filter((organization) => happenedBy(organization.usageStartedAt, end));
      return { coverage: percent(using.length, created.length) };
    }),
    coverageDistribution: [
      { category: "Covered", value: withDatasources },
      { category: "Not covered", value: total - withDatasources },
    ],
    usageDistribution: [
      { category: "Covered", value: withUsage },
      { category: "Not covered", value: total - withUsage },
    ],
    providerDistribution: CLOUD_PROVIDERS.map((provider) => ({
      category: PROVIDER_LABELS[provider],
      value: Number(latest?.[provider] ?? 0),
    })),
    providerTrend,
    topOrganizations: organizations
      .map((organization) => ({
        organization: organization.name,
        spend: spendIn(organization, LATEST_MONTH, providers),
      }))
      .filter((row) => row.spend > 0)
      .sort((a, b) => b.spend - a.spend)
      .slice(0, TOP_ORGANIZATIONS_COUNT),
  };
}

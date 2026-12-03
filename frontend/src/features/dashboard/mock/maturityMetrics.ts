import { MATURITY_LEVEL_KEYS, MaturityMetrics } from "../api/model";
import { DashboardFilters } from "../components/DashboardFiltersContext";
import {
  createdBy,
  datasourcesOf,
  filterOrganizations,
  maturityLevelAt,
  MockOrganization,
  monthlyRows,
  NOW,
  pickedProviders,
  zeroes,
} from "./organizations";

function countByLevel(organizations: MockOrganization[], end: string) {
  const row = zeroes(MATURITY_LEVEL_KEYS);
  for (const organization of organizations) {
    row[MATURITY_LEVEL_KEYS[maturityLevelAt(organization, end)]] += 1;
  }
  return row;
}

/** "2026 H1" for an organization created in the first half of 2026. */
function halfYearOf(organization: MockOrganization): string {
  const created = new Date(organization.createdAt);
  return `${created.getUTCFullYear()} H${created.getUTCMonth() < 6 ? 1 : 2}`;
}

export function buildMaturityMetrics(filters: DashboardFilters): MaturityMetrics {
  const organizations = filterOrganizations(filters);
  const providers = pickedProviders(filters);
  const levelsNow = countByLevel(organizations, NOW);
  const halfYears = [...new Set(organizations.map(halfYearOf))].sort();

  return {
    distribution: MATURITY_LEVEL_KEYS.map((key, level) => ({
      category: `Level ${level}`,
      value: levelsNow[key],
    })),
    byLevel: halfYears.map((bucket) => ({
      bucket,
      ...countByLevel(
        organizations.filter((organization) => halfYearOf(organization) === bucket),
        NOW,
      ),
    })),
    progression: monthlyRows((end) => countByLevel(createdBy(organizations, end), end)),
    rows: organizations.map((organization) => ({
      id: organization.id,
      organizationName: organization.name,
      level: maturityLevelAt(organization, NOW),
      dataSources: datasourcesOf(organization, providers).length,
      hasConsumption: organization.dataAvailableAt !== null,
      hasUsage: organization.usageStartedAt !== null,
      hasRecommendations: organization.recommendationsAt !== null,
      lastActivity: organization.lastActivityAt,
    })),
  };
}

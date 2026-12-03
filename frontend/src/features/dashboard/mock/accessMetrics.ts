import {
  AccessMetrics,
  BILLING_STATUSES,
  CLOUD_PROVIDERS,
  ENGAGEMENT_LEVELS,
  EngagementLevel,
  HyperscalerCombination,
} from "../api/model";
import { DashboardFilters } from "../components/DashboardFiltersContext";
import {
  datasourcesOf,
  filterOrganizations,
  isInRange,
  MockUser,
  NOW,
  pickedProviders,
  zeroes,
} from "./organizations";

const DAY_MS = 24 * 60 * 60 * 1000;

/** The level a last login gives, counted back from `NOW`; no login at all is dormant. */
function engagementOf(lastLoginAt: string | null): EngagementLevel {
  if (lastLoginAt === null) return "dormant";
  const days = (Date.parse(NOW) - Date.parse(lastLoginAt)) / DAY_MS;
  if (days <= 30) return "engaged";
  return days <= 90 ? "idle" : "dormant";
}

/** The most recent login of the given users. Same-format UTC strings sort as dates. */
function lastLoginOf(users: MockUser[]): string | null {
  return users.reduce<string | null>(
    (latest, { lastLoginAt }) =>
      lastLoginAt !== null && (latest === null || lastLoginAt > latest) ? lastLoginAt : latest,
    null,
  );
}

/**
 * The tab's sidebar offers no Created or Updated range, so none applies here. A pick of users
 * (a type, a last-login range) keeps the organizations that have such a user and counts those
 * users only, their engagement included; the engagement pick then keeps the picked levels.
 */
export function buildAccessMetrics(filters: DashboardFilters): AccessMetrics {
  const providers = pickedProviders(filters);
  const { lastLogin: loginRange, userTypes, engagements } = filters;
  const picksUsers = userTypes.length > 0 || Boolean(loginRange);

  const isPicked = (user: MockUser) =>
    (userTypes.length === 0 || userTypes.includes(user.isAdmin ? "admin" : "user")) &&
    (!loginRange || (user.lastLoginAt !== null && isInRange(user.lastLoginAt, loginRange)));

  const kept = filterOrganizations({ ...filters, dates: {} }).flatMap((organization) => {
    const users = organization.users.filter(isPicked);
    const lastLogin = lastLoginOf(users);
    const level = engagementOf(lastLogin);
    const isKept =
      (!picksUsers || users.length > 0) &&
      (engagements.length === 0 || engagements.includes(level));
    return isKept ? [{ organization, users, lastLogin, level }] : [];
  });

  const engagement = Object.fromEntries(
    ENGAGEMENT_LEVELS.map((level) => [level, zeroes(BILLING_STATUSES)]),
  ) as AccessMetrics["engagement"];
  const onProvider = zeroes(CLOUD_PROVIDERS);
  const combinations = new Map<string, HyperscalerCombination>();

  const organizationRows = kept.map(({ organization, users, lastLogin, level }) => {
    const datasources = datasourcesOf(organization, providers);
    const used = CLOUD_PROVIDERS.filter((provider) =>
      datasources.some((source) => source.provider === provider),
    );

    engagement[level][organization.billingStatus] += 1;
    const combination = combinations.get(used.join()) ?? { providers: used, organizations: 0 };
    combination.organizations += 1;
    combinations.set(used.join(), combination);
    for (const provider of used) onProvider[provider] += 1;

    return {
      id: organization.id,
      organizationName: organization.name,
      operationsExternalId: organization.operationsExternalId,
      status: organization.status,
      billingStatus: organization.billingStatus,
      engagement: level,
      users: users.length,
      admins: users.filter((user) => user.isAdmin).length,
      activeUsers: users.filter((user) => engagementOf(user.lastLoginAt) === "engaged").length,
      lastLogin,
      providers: used,
      dataSources: datasources.length,
    };
  });

  return {
    engagement,
    hyperscalers: {
      organizations: onProvider,
      // Of two sets as large, the one on fewer providers comes first.
      combinations: [...combinations.values()].sort(
        (a, b) => b.organizations - a.organizations || a.providers.length - b.providers.length,
      ),
    },
    organizationRows,
    userRows: kept.flatMap(({ organization, users }) =>
      users.map((user) => ({
        id: user.id,
        name: user.name,
        email: user.email,
        organizationId: organization.id,
        organizationName: organization.name,
        isAdmin: user.isAdmin,
        createdAt: user.createdAt,
        lastLogin: user.lastLoginAt,
      })),
    ),
  };
}

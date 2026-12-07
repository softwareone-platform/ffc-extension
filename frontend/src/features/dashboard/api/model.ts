/**
 * Dashboard domain enumerations. The `*_STATUSES`/`*_PROVIDERS` tuples back both the type
 * unions and the runtime option lists rendered in the filter sidebar.
 */
export const ORGANISATION_STATUSES = ["active", "terminated", "deleted"] as const;
export const BILLING_STATUSES = ["paid", "trial"] as const;
export const CLOUD_PROVIDERS = ["azure", "aws", "gcp"] as const;

export type OrganisationStatus = (typeof ORGANISATION_STATUSES)[number];
export type BillingStatus = (typeof BILLING_STATUSES)[number];
export type CloudProvider = (typeof CLOUD_PROVIDERS)[number];

/**
 * A row of chart data: one category field plus one numeric field per series. Monthly rows key
 * the category as `month`/`period` holding the ISO 8601 UTC month start (`2025-12-01T00:00:00Z`).
 */
export type MetricPoint = Record<string, string | number>;

export type DistributionSlice = {
  category: string;
  value: number;
};

export type ConsumptionMetrics = {
  monthlySpend: {
    /** Spend for the latest closed month, matching `spendTrend[length-1].spend`. */
    currentMonth: number;
    /** Spend for the month before `currentMonth`, matching `spendTrend[length-2].spend`. */
    previousMonth: number;
    /** Signed percent change from `previousMonth` to `currentMonth` (e.g. 5.44 or -1.2). */
    monthOverMonthChange: number;
  };
  coverage: {
    /** Share of organisations streaming consumption data (0-100). */
    consumptionCoverage: number;
    /** Share of organisations with at least one connected datasource (0-100). */
    datasourceCoverage: number;
    /** Share of organisations with active FinOps usage (0-100), matches `usageCoverageTrend` tail. */
    usageCoverage: number;
  };
  spendTrend: MetricPoint[];
  usageCoverageTrend: MetricPoint[];
  coverageDistribution: DistributionSlice[];
  usageDistribution: DistributionSlice[];
  providerDistribution: DistributionSlice[];
  providerTrend: MetricPoint[];
  topOrganizations: MetricPoint[];
};

/** An active organization that has not connected any datasource yet. */
export type OrganizationWithoutDatasources = {
  id: string;
  organizationName: string;
  /** ISO 8601 UTC datetime the organization was created. */
  createdAt: string;
  billingStatus: BillingStatus;
};

/** An organization ranked by spend for the Top 5 table. */
export type TopSpendOrganization = {
  id: string;
  organizationName: string;
  status: OrganisationStatus;
  /** Spend for the latest closed month, in USD. */
  monthlySpend: number;
};

export type AdoptionMetrics = {
  organizationsOverview: {
    active: number;
    terminated: number;
    deleted: number;
    /**
     * Organisations per status at each month's end, by the status they had then; the tail row
     * matches the counts above.
     */
    byStatus: MetricPoint[];
  };
  datasources: {
    /** Total datasource connections across all orgs (sum of `byProvider` tail row). */
    datasourceCount: number;
    /** Count of organisations with ≥1 datasource (matches `adoptionFunnel` tail `connected`). */
    orgsWithDatasources: number;
    /** Count of organisations with 0 datasources. */
    orgsWithoutDatasources: number;
    byProvider: MetricPoint[];
  };
  adoptionFunnel: MetricPoint[];
  /** Active organizations with zero datasources, for the follow-up table. */
  organizationsWithoutDatasources: OrganizationWithoutDatasources[];
  /** Candidates for the Top 5 by spend; the API narrows them to the status filter. */
  topOrganizationsBySpend: TopSpendOrganization[];
  trialVsPaid: {
    trial: number;
    paid: number;
    distribution: DistributionSlice[];
    /** Organisations per plan at each month's end; the tail row matches `trial` and `paid`. */
    monthlyTrend: MetricPoint[];
  };
};

/** The FinOps maturity levels, lowest first; a level's number is its index here. */
export const MATURITY_LEVEL_KEYS = [
  "registered",
  "connected",
  "visible",
  "optimizing",
  "operationalized",
] as const;

export type MaturityRow = {
  id: string;
  organizationName: string;
  /** Index into `MATURITY_LEVEL_KEYS`. */
  level: number;
  dataSources: number;
  hasConsumption: boolean;
  hasUsage: boolean;
  hasRecommendations: boolean;
  /** ISO 8601 UTC datetime (e.g. `2025-12-01T00:00:00Z`) — sorts chronologically as a string. */
  lastActivity: string;
};

export type MaturityMetrics = {
  /** Organisations per maturity level today; the values sum to `rows.length`. */
  distribution: DistributionSlice[];
  /** The same counts split by the half-year the organisation was created in (`2026 H1`). */
  byLevel: MetricPoint[];
  /** Organisations per level at each month's end; the tail row matches `distribution`. */
  progression: MetricPoint[];
  /** One row per organisation the filters leave. */
  rows: MaturityRow[];
};

/**
 * An organization by its most recent login: `engaged` within 30 days, `idle` within 90,
 * `dormant` longer ago or never. The Users view filters by it.
 */
export const ENGAGEMENT_LEVELS = ["engaged", "idle", "dormant"] as const;

export type EngagementLevel = (typeof ENGAGEMENT_LEVELS)[number];

export const USER_TYPES = ["admin", "user"] as const;
export type UserType = (typeof USER_TYPES)[number];

export type AccessUserRow = {
  id: string;
  name: string;
  email: string;
  organizationId: string;
  organizationName: string;
  isAdmin: boolean;
  /** ISO 8601 UTC datetime the user was added to the organization. */
  createdAt: string;
  /** ISO 8601 UTC datetime; `null` for a user who has never logged in. */
  lastLogin: string | null;
};

/**
 * How recently a user last logged in. The windows are cumulative: a login within 30 days is
 * also one within 90 and 180.
 */
export const LOGIN_WINDOWS = ["last30Days", "last90Days", "last180Days"] as const;

export type LoginWindow = (typeof LOGIN_WINDOWS)[number];

/** Users who logged in within each window. */
export type ActiveUsers = Record<LoginWindow, number>;

export type UserActivity = ActiveUsers & {
  /** Users who have never logged in. */
  never: number;
  /** Every user counted; matches `userRows.length`. */
  users: number;
};

export type ActiveUsersOrganization = UserActivity & {
  id: string;
  organizationName: string;
};

export type AccessMetrics = {
  userActivity: UserActivity;
  /**
   * The ten organizations with the most users active in the last 30 days, most first; of two
   * as active, the one with more users. Only organizations with such a user.
   */
  topOrganizationsByActiveUsers: ActiveUsersOrganization[];
  /** One row per user of the organizations the filters leave. */
  userRows: AccessUserRow[];
};

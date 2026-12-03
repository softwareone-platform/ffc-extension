import { addDays, startOfDay } from "date-fns";

import {
  BillingStatus,
  CLOUD_PROVIDERS,
  CloudProvider,
  MetricPoint,
  ORGANISATION_STATUSES,
  OrganisationStatus,
} from "../api/model";
import { DashboardFilters } from "../components/DashboardFiltersContext";
import { DATE_FIELDS, DateRange } from "../components/dateRanges";
import organizationsJson from "./organizations.json";

/** A user of one organization; `lastLoginAt` is `null` until the first login. */
export type MockUser = {
  id: string;
  name: string;
  email: string;
  isAdmin: boolean;
  createdAt: string;
  lastLoginAt: string | null;
};

/**
 * One organization as the dashboard mock stores it. Every card counts these records, so two
 * figures about the same organizations always agree. Dates are ISO 8601 UTC datetimes; a
 * `null` date means it has not happened.
 */
export type MockOrganization = {
  id: string;
  name: string;
  /** The Marketplace agreement the organization was created for. */
  operationsExternalId: string;
  /** Matches the dates: `deletedAt` set means deleted, `terminatedAt` set means terminated. */
  status: OrganisationStatus;
  /** Paid once `paidAt` is set, trial until then. */
  billingStatus: BillingStatus;
  createdAt: string;
  updatedAt: string;
  terminatedAt: string | null;
  deletedAt: string | null;
  paidAt: string | null;
  datasources: { provider: CloudProvider; connectedAt: string }[];
  /** Maturity milestones, in order; each needs the one before it. */
  dataAvailableAt: string | null;
  usageStartedAt: string | null;
  recommendationsAt: string | null;
  operationalizedAt: string | null;
  lastActivityAt: string;
  /** Who can log in, the creating admin first. A deleted organization keeps nobody. */
  users: MockUser[];
  /** Spend per provider for each month the organization had any, within `MONTHS`. */
  spend: ({ month: string } & Record<CloudProvider, number>)[];
};

// A JSON import widens `"active"` to `string`, so the cast is unavoidable; demanding every key
// first makes a renamed or missing field fail the type-check instead of passing silently.
const asOrganizations = (body: Record<keyof MockOrganization, unknown>[]) =>
  body as MockOrganization[];

export const ORGANIZATIONS = asOrganizations(organizationsJson);

/** The months every trend chart shows, oldest first, as ISO month starts. */
export const MONTHS = [
  ...new Set(ORGANIZATIONS.flatMap((organization) => organization.spend.map((row) => row.month))),
].sort();

export const LATEST_MONTH = MONTHS[MONTHS.length - 1];

/** The first moment after `month`: an event before it had happened by that month's end. */
export function monthEnd(month: string): string {
  const start = new Date(month);
  return new Date(Date.UTC(start.getUTCFullYear(), start.getUTCMonth() + 1, 1))
    .toISOString()
    .replace(".000Z", "Z");
}

/** Whether a dated event had happened before `end`. Same-format UTC strings sort as dates. */
export const happenedBy = (at: string | null, end: string): at is string => at !== null && at < end;

export function statusAt(organization: MockOrganization, end: string): OrganisationStatus {
  if (happenedBy(organization.deletedAt, end)) return "deleted";
  if (happenedBy(organization.terminatedAt, end)) return "terminated";
  return "active";
}

export const billingStatusAt = (organization: MockOrganization, end: string): BillingStatus =>
  happenedBy(organization.paidAt, end) ? "paid" : "trial";

/** Index into `MATURITY_LEVELS`: the furthest milestone reached before `end`. */
export function maturityLevelAt(organization: MockOrganization, end: string): number {
  if (happenedBy(organization.operationalizedAt, end)) return 4;
  if (happenedBy(organization.recommendationsAt, end)) return 3;
  if (happenedBy(organization.dataAvailableAt, end)) return 2;
  return organization.datasources.some((source) => happenedBy(source.connectedAt, end)) ? 1 : 0;
}

/** After every event in the mock, for the figures that describe today. */
export const NOW = monthEnd(LATEST_MONTH);

/** A filter with nothing picked lets every value through. */
export const picksOrAll = <T extends string>(picks: readonly T[], all: readonly T[]) =>
  picks.length === 0 ? all : picks;

export const pickedProviders = (filters: DashboardFilters) =>
  picksOrAll(filters.providers, CLOUD_PROVIDERS);

export const pickedStatuses = (filters: DashboardFilters) =>
  picksOrAll(filters.statuses, ORGANISATION_STATUSES);

// Both end days count, in the user's time zone, as on the Organizations list the links open.
export function isInRange(at: string, { from, to }: DateRange): boolean {
  const date = new Date(at);
  return date >= startOfDay(from) && date < startOfDay(addDays(to, 1));
}

const DATE_OF = { created: "createdAt", updated: "updatedAt" } as const;

/**
 * The organizations the sidebar's picks leave. `ignore` skips one filter, for a chart that
 * shows the history of that very value: an organization terminated today was active before.
 */
export function filterOrganizations(
  filters: DashboardFilters,
  ignore?: "statuses" | "billingStatuses",
): MockOrganization[] {
  // A ticked date field without a range filters nothing; with several, any one is enough.
  const ranges = DATE_FIELDS.flatMap((field) => {
    const range = filters.dates[field];
    return range ? [{ key: DATE_OF[field], range }] : [];
  });

  return ORGANIZATIONS.filter(
    (organization) =>
      (ignore === "statuses" ||
        filters.statuses.length === 0 ||
        filters.statuses.includes(organization.status)) &&
      (ignore === "billingStatuses" ||
        filters.billingStatuses.length === 0 ||
        filters.billingStatuses.includes(organization.billingStatus)) &&
      (filters.providers.length === 0 ||
        organization.datasources.some((source) => filters.providers.includes(source.provider))) &&
      (ranges.length === 0 || ranges.some(({ key, range }) => isInRange(organization[key], range))),
  );
}

/** The organization's datasources on the picked providers. */
export const datasourcesOf = (
  organization: MockOrganization,
  providers: readonly CloudProvider[],
) => organization.datasources.filter((source) => providers.includes(source.provider));

/** The organization's spend in `month` on the picked providers. */
export function spendIn(
  organization: MockOrganization,
  month: string,
  providers: readonly CloudProvider[],
): number {
  const row = organization.spend.find((item) => item.month === month);
  return row ? providers.reduce((sum, provider) => sum + row[provider], 0) : 0;
}

/** A chart row per month of `MONTHS`: the month, then whatever `build` counts by its end. */
export const monthlyRows = (build: (end: string, month: string) => Record<string, number>) =>
  MONTHS.map((month): MetricPoint => ({ month, ...build(monthEnd(month), month) }));

/** The organizations that existed by `end`. */
export const createdBy = (organizations: MockOrganization[], end: string) =>
  organizations.filter((organization) => organization.createdAt < end);

/** `{ a: 0, b: 0 }` for the given keys, ready to count into. */
export const zeroes = <T extends string>(keys: readonly T[]) =>
  Object.fromEntries(keys.map((key) => [key, 0])) as Record<T, number>;

/** Whole percent of `part` in `total`; 0 when there is nothing to take a share of. */
export const percent = (part: number, total: number) =>
  total === 0 ? 0 : Math.round((part / total) * 100);

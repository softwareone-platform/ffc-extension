import { createContext, useContext } from "react";

import { format, isValid, parse } from "date-fns";

import {
  BILLING_STATUSES,
  BillingStatus,
  CLOUD_PROVIDERS,
  CloudProvider,
  ENGAGEMENT_LEVELS,
  EngagementLevel,
  ORGANISATION_STATUSES,
  OrganisationStatus,
  USER_TYPES,
  UserType,
} from "../api/model";
import { DATE_FIELDS, DateField, DateRange } from "./dateRanges";

export type DashboardFilters = {
  /**
   * The ticked date fields; an unticked field is absent. A ticked one is `null` until the
   * user picks its range, and filters nothing until then.
   */
  dates: Partial<Record<DateField, DateRange | null>>;
  statuses: OrganisationStatus[];
  billingStatuses: BillingStatus[];
  providers: CloudProvider[];
  /**
   * The three picks below belong to the Users & Access tab: only its sidebar offers them and
   * only it applies them, as it leaves out `dates`. `lastLogin` is ticked like a date field:
   * absent when unticked, `null` until it has a range.
   */
  lastLogin?: DateRange | null;
  engagements: EngagementLevel[];
  userTypes: UserType[];
};

export type DashboardFiltersContextValue = {
  filters: DashboardFilters;
  setFilters: (next: DashboardFilters) => void;
  /** Drops every filter param from the URL, back to nothing picked. */
  resetFilters: () => void;
};

export const DashboardFiltersContext = createContext<DashboardFiltersContextValue | null>(null);

export function useDashboardFilters() {
  const ctx = useContext(DashboardFiltersContext);
  if (!ctx) {
    throw new Error("useDashboardFilters must be used within DashboardFiltersProvider");
  }
  return ctx;
}

const PARAMS = {
  dateFields: "dateFields",
  statuses: "statuses",
  billingStatuses: "billingStatuses",
  providers: "providers",
  engagements: "engagements",
  userTypes: "userTypes",
} as const;

// The last login is ticked through `dateFields` like the organization dates.
const LAST_LOGIN = "lastLogin";

// A ticked field's range travels as `createdFrom` / `createdTo`, once it has one.
const rangeParams = (field: DateField | typeof LAST_LOGIN) => ({
  from: `${field}From`,
  to: `${field}To`,
});

const DATE_FORMAT = "yyyy-MM-dd";

function parseDate(value: string | null): Date | undefined {
  if (!value) return undefined;
  const date = parse(value, DATE_FORMAT, new Date());
  return isValid(date) ? date : undefined;
}

// Drops unknown values, so a hand-edited URL can't put an invalid pick into the filters.
function parseList<T extends string>(value: string | null, allowed: readonly T[]): T[] {
  if (!value) return [];
  const picks = new Set(value.split(","));
  return allowed.filter((item) => picks.has(item));
}

// A range needs both ends in order; half of one leaves the field ticked without a range.
function parseRange(params: URLSearchParams, field: DateField | typeof LAST_LOGIN) {
  const from = parseDate(params.get(rangeParams(field).from));
  const to = parseDate(params.get(rangeParams(field).to));
  return from && to && from <= to ? { from, to } : null;
}

function parseDates(params: URLSearchParams): DashboardFilters["dates"] {
  const dates: DashboardFilters["dates"] = {};
  for (const field of parseList(params.get(PARAMS.dateFields), DATE_FIELDS)) {
    dates[field] = parseRange(params, field);
  }
  return dates;
}

export function parseDashboardFilters(params: URLSearchParams): DashboardFilters {
  const isLastLoginTicked = parseList(params.get(PARAMS.dateFields), [LAST_LOGIN]).length > 0;
  return {
    dates: parseDates(params),
    statuses: parseList(params.get(PARAMS.statuses), ORGANISATION_STATUSES),
    billingStatuses: parseList(params.get(PARAMS.billingStatuses), BILLING_STATUSES),
    providers: parseList(params.get(PARAMS.providers), CLOUD_PROVIDERS),
    ...(isLastLoginTicked ? { lastLogin: parseRange(params, LAST_LOGIN) } : {}),
    engagements: parseList(params.get(PARAMS.engagements), ENGAGEMENT_LEVELS),
    userTypes: parseList(params.get(PARAMS.userTypes), USER_TYPES),
  };
}

// Writes only what is picked, so an untouched dashboard has an empty query.
export function toDashboardSearchParams(filters: DashboardFilters): URLSearchParams {
  const params = new URLSearchParams();
  if (filters.statuses.length > 0) {
    params.set(PARAMS.statuses, filters.statuses.join(","));
  }
  if (filters.billingStatuses.length > 0) {
    params.set(PARAMS.billingStatuses, filters.billingStatuses.join(","));
  }
  if (filters.providers.length > 0) {
    params.set(PARAMS.providers, filters.providers.join(","));
  }
  if (filters.engagements.length > 0) {
    params.set(PARAMS.engagements, filters.engagements.join(","));
  }
  if (filters.userTypes.length > 0) {
    params.set(PARAMS.userTypes, filters.userTypes.join(","));
  }
  const ticked = [
    ...DATE_FIELDS.filter((field) => field in filters.dates).map(
      (field) => [field, filters.dates[field]] as const,
    ),
    ...(filters.lastLogin === undefined ? [] : [[LAST_LOGIN, filters.lastLogin] as const]),
  ];
  if (ticked.length > 0) {
    params.set(PARAMS.dateFields, ticked.map(([field]) => field).join(","));
  }
  for (const [field, range] of ticked) {
    if (range) {
      const { from, to } = rangeParams(field);
      // Local calendar date: `toISOString` would shift midnight into the previous UTC day.
      params.set(from, format(range.from, DATE_FORMAT));
      params.set(to, format(range.to, DATE_FORMAT));
    }
  }
  return params;
}

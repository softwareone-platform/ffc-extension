import { createContext, useContext } from "react";

import { format, isValid, parse } from "date-fns";

import {
  BILLING_STATUSES,
  BillingStatus,
  CLOUD_PROVIDERS,
  CloudProvider,
  ORGANISATION_STATUSES,
  OrganisationStatus,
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

// Billing picks travel as `billingStatuses` so they don't collide with the per-link
// `?billing=paid` param on the Trial vs Paid KPI tiles.
const PARAMS = {
  dateFields: "dateFields",
  statuses: "statuses",
  billingStatuses: "billingStatuses",
  providers: "providers",
} as const;

// A ticked field's range travels as `createdFrom` / `createdTo`, once it has one.
const rangeParams = (field: DateField) => ({ from: `${field}From`, to: `${field}To` });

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

function parseDates(params: URLSearchParams): DashboardFilters["dates"] {
  const dates: DashboardFilters["dates"] = {};
  for (const field of parseList(params.get(PARAMS.dateFields), DATE_FIELDS)) {
    const from = parseDate(params.get(rangeParams(field).from));
    const to = parseDate(params.get(rangeParams(field).to));
    // A range needs both ends in order; half of one leaves the field ticked without a range.
    dates[field] = from && to && from <= to ? { from, to } : null;
  }
  return dates;
}

export function parseDashboardFilters(params: URLSearchParams): DashboardFilters {
  return {
    dates: parseDates(params),
    statuses: parseList(params.get(PARAMS.statuses), ORGANISATION_STATUSES),
    billingStatuses: parseList(params.get(PARAMS.billingStatuses), BILLING_STATUSES),
    providers: parseList(params.get(PARAMS.providers), CLOUD_PROVIDERS),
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
  const dateFields = DATE_FIELDS.filter((field) => field in filters.dates);
  if (dateFields.length > 0) {
    params.set(PARAMS.dateFields, dateFields.join(","));
  }
  for (const field of dateFields) {
    const range = filters.dates[field];
    if (range) {
      const { from, to } = rangeParams(field);
      // Local calendar date: `toISOString` would shift midnight into the previous UTC day.
      params.set(from, format(range.from, DATE_FORMAT));
      params.set(to, format(range.to, DATE_FORMAT));
    }
  }
  return params;
}

// Appends the current dashboard filters to a path so the destination view (Organizations,
// Entitlements, …) can hydrate the same cohort. Preserves any per-link params the caller
// already encoded (e.g. `?billing=paid` on a Trial vs Paid KPI tile) by using the right separator.
export function withDashboardFilters(path: string, filters: DashboardFilters): string {
  const query = toDashboardSearchParams(filters).toString();
  // No picks write nothing, and a bare separator would leave `?` or `&` on the link.
  if (!query) {
    return path;
  }
  const separator = path.includes("?") ? "&" : "?";
  return `${path}${separator}${query}`;
}

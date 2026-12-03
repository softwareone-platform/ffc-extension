import type { DashboardFilters } from "~features/dashboard/components/DashboardFiltersContext";

/** The dashboard's sidebar with nothing picked, plus the picks a spec names. */
export function makeDashboardFilters(overrides: Partial<DashboardFilters> = {}): DashboardFilters {
  return {
    dates: {},
    statuses: [],
    billingStatuses: [],
    providers: [],
    engagements: [],
    userTypes: [],
    ...overrides,
  };
}

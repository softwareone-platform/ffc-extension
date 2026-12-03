import { addDays, endOfDay, startOfDay, subDays } from "date-fns";

import type { Expression, GridViewDefinition } from "@swo/design-system/grid";

import type { OrganizationStatus } from "~api/ffc-api-model";
import { PATHS } from "~organizations/paths";

import { MAIN_VIEW_SORT } from "./hooks/useViews";
import {
  MOCK_BILLING_STATUSES,
  MOCK_CLOUD_PROVIDERS,
  MOCK_FILTER_FIELDS,
} from "./mockFilterFields";

// The DS Grid reads `?view=<json>` as a temporary view. It wins over the filters and view a
// user saved for the grid, which a plain filter param does not.
const VIEW_PARAM = "view";
const VIEW_NAME = "linked";

const DATE_FIELDS = {
  created: "events.created.at",
  updated: "events.updated.at",
} as const;

type ListFilters = {
  /** First and last day of the range, both included. */
  from: Date;
  to: Date;
  /** The dates the range is matched against; with several, any one of them in range is enough. */
  dateFields: readonly (keyof typeof DATE_FIELDS)[];
  statuses: readonly OrganizationStatus[];
  /** Mock: shown in the grid's filter, not sent to the API. */
  billingStatuses: readonly string[];
  /** Mock: shown in the grid's filter, not sent to the API. */
  providers: readonly string[];
};

const STATUSES: readonly OrganizationStatus[] = ["active", "terminated", "deleted"];

// A list field in the grid's filter editor takes one value with Equal or Not equal, so a pick
// of several values is written as "not" each value left out. Picking none or all adds nothing.
function conditionsFor(
  field: string,
  options: readonly string[],
  picks: readonly string[],
): Expression[] {
  const picked = options.filter((option) => picks.includes(option));
  if (picked.length === 0 || picked.length === options.length) {
    return [];
  }
  if (picked.length === 1) {
    return [{ operator: "eq", field, value: picked[0] }];
  }
  return options
    .filter((option) => !picks.includes(option))
    .map((option) => ({ operator: "neq", field, value: option }));
}

// The grid filters dates with "after" and "before" only, both exclusive, so the inclusive
// range runs from the last moment of the day before it to the first moment of the day after.
function rangeConditions(field: string, from: Date, to: Date): Expression[] {
  return [
    { operator: "gt", field, value: endOfDay(subDays(from, 1)).toISOString() },
    { operator: "lt", field, value: startOfDay(addDays(to, 1)).toISOString() },
  ];
}

/** Path to the list on a temporary view with the given picks; the plain list when there are none. */
export function organizationsWithFilters(
  { from, to, dateFields, statuses, billingStatuses, providers }: ListFilters,
  title: string,
): string {
  if (dateFields.length + statuses.length + billingStatuses.length + providers.length === 0) {
    return PATHS.root;
  }
  const conditions: Expression[] = [
    // Without a status pick, keep deleted organizations out, as the main view does.
    ...(statuses.length > 0
      ? conditionsFor("status", STATUSES, statuses)
      : [{ operator: "neq", field: "status", value: "deleted" } as const]),
    ...conditionsFor(MOCK_FILTER_FIELDS.billingStatus, MOCK_BILLING_STATUSES, billingStatuses),
    ...conditionsFor(MOCK_FILTER_FIELDS.cloudProvider, MOCK_CLOUD_PROVIDERS, providers),
  ];
  // One `and` group per date field, each repeating the other conditions: the editor can't
  // nest an `or` inside an `and`.
  const groups: Expression[] =
    dateFields.length === 0
      ? [{ operator: "and", value: conditions }]
      : dateFields.map((dateField) => ({
          operator: "and",
          value: [...conditions, ...rangeConditions(DATE_FIELDS[dateField], from, to)],
        }));
  const view: GridViewDefinition = {
    name: VIEW_NAME,
    title,
    configuration: {
      // The grid's filter editor works on an `or` of `and` groups.
      filters: { operator: "or", value: groups },
      sort: MAIN_VIEW_SORT,
    },
  };
  return `${PATHS.root}?${new URLSearchParams({ [VIEW_PARAM]: JSON.stringify(view) })}`;
}

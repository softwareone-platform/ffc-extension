import { addDays, endOfDay, startOfDay, subDays } from "date-fns";

import type { Expression, GridViewDefinition } from "@swo/design-system/grid";

import type { OrganizationStatus } from "~api/ffc-api-model";
import { PATHS } from "~organizations/paths";

import { MAIN_VIEW_SORT } from "./hooks/useViews";
import {
  MOCK_BILLING_STATUSES,
  MOCK_CLOUD_PROVIDERS,
  MOCK_DATASOURCE_STATES,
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

type DateField = keyof typeof DATE_FIELDS;

export type ListFilters = {
  /**
   * A range per date to match, first and last day both included; with several, any one of
   * them in its range is enough. A date without a range yet is left out.
   */
  dates: Partial<Record<DateField, { from: Date; to: Date } | null>>;
  statuses: readonly OrganizationStatus[];
  /** Mock: shown in the grid's filter, not sent to the API. */
  billingStatuses: readonly string[];
  /** Mock: shown in the grid's filter, not sent to the API. */
  providers: readonly string[];
  /** Mock: shown in the grid's filter, not sent to the API. */
  datasources?: (typeof MOCK_DATASOURCE_STATES)[number];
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
  { dates, statuses, billingStatuses, providers, datasources }: ListFilters,
  title: string,
): string {
  const ranges = (Object.keys(DATE_FIELDS) as DateField[]).flatMap((dateField) => {
    const range = dates[dateField];
    return range ? [rangeConditions(DATE_FIELDS[dateField], range.from, range.to)] : [];
  });
  const picks = ranges.length + statuses.length + billingStatuses.length + providers.length;
  if (picks === 0 && !datasources) {
    return PATHS.root;
  }
  const conditions: Expression[] = [
    // Without a status pick, keep deleted organizations out, as the main view does.
    ...(statuses.length > 0
      ? conditionsFor("status", STATUSES, statuses)
      : [{ operator: "neq", field: "status", value: "deleted" } as const]),
    ...conditionsFor(MOCK_FILTER_FIELDS.billingStatus, MOCK_BILLING_STATUSES, billingStatuses),
    ...conditionsFor(MOCK_FILTER_FIELDS.cloudProvider, MOCK_CLOUD_PROVIDERS, providers),
    ...(datasources
      ? [{ operator: "eq", field: MOCK_FILTER_FIELDS.datasources, value: datasources } as const]
      : []),
  ];
  // One `and` group per date field, each repeating the other conditions: the editor can't
  // nest an `or` inside an `and`.
  const groups: Expression[] =
    ranges.length === 0
      ? [{ operator: "and", value: conditions }]
      : ranges.map((range) => ({ operator: "and", value: [...conditions, ...range] }));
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

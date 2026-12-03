import type { GridViewDefinition } from "@swo/design-system/grid";

import type { OrganizationStatus } from "~api/ffc-api-model";
import { PATHS } from "~organizations/paths";

import { MAIN_VIEW_SORT } from "./hooks/useViews";

// The DS Grid reads `?view=<json>` as a temporary view. It wins over the filters and view a
// user saved for the grid, which a plain filter param does not.
const VIEW_PARAM = "view";
const VIEW_NAME = "linked";

/** Path to the list with a temporary view filtered to `statuses`; the plain list when empty. */
export function organizationsWithStatuses(
  statuses: readonly OrganizationStatus[],
  title: string,
): string {
  if (statuses.length === 0) {
    return PATHS.root;
  }
  const view: GridViewDefinition = {
    name: VIEW_NAME,
    title,
    configuration: {
      filters: {
        operator: "or",
        value: statuses.map((status) => ({ operator: "eq", field: "status", value: status })),
      },
      sort: MAIN_VIEW_SORT,
    },
  };
  return `${PATHS.root}?${new URLSearchParams({ [VIEW_PARAM]: JSON.stringify(view) })}`;
}

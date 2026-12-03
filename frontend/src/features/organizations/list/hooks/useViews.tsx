import { useMemo } from "react";

import type { GridFieldSortOperation } from "@swo/design-system/grid";

import { useFixedT } from "~shared/hooks/useFixedT";

export const MAIN_VIEW_SORT: GridFieldSortOperation[] = [
  { field: "events.updated.at", direction: "desc" },
];

export function useViews() {
  const tView = useFixedT("shared:grid:views");

  return useMemo(() => {
    return [
      {
        name: "main",
        title: tView("mainOrganizations"),
        configuration: {
          filters: {
            operator: "or",
            value: [{ operator: "neq", field: "status", value: "deleted" }],
          },
          sort: MAIN_VIEW_SORT,
        },
      },
      {
        name: "active",
        title: tView("activeOrganizations"),
        configuration: {
          filters: {
            operator: "and",
            value: [{ operator: "eq", field: "status", value: "active" }],
          },
          sort: [{ field: "name", direction: "asc" }],
        },
      },
      {
        name: "deleted",
        title: tView("deletedOrganizations"),
        configuration: {
          filters: {
            operator: "and",
            value: [{ operator: "eq", field: "status", value: "deleted" }],
          },
          sort: [{ field: "name", direction: "asc" }],
        },
      },
    ];
  }, [tView]);
}

import type { GridToolbarConfiguration } from "@swo/design-system/grid";

/**
 * The toolbar of a grid over rows already in memory: without a views menu that has no views
 * in it, and without a Refresh that has nothing to fetch again.
 */
export const COMPACT_GRID_TOOLBAR: GridToolbarConfiguration["toolbar"] = {
  isToHideViews: true,
  isToHideRefresh: true,
};

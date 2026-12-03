import type { GridToolbarConfiguration } from "@swo/design-system/grid";

/**
 * The toolbar of a grid in a half-width panel: no room for a views menu with no views in it,
 * or for a Refresh that has nothing to fetch again.
 */
export const COMPACT_GRID_TOOLBAR: GridToolbarConfiguration["toolbar"] = {
  isToHideViews: true,
  isToHideRefresh: true,
};

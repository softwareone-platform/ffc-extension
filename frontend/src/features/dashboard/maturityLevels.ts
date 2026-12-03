import { CHART_COLORS, XySeriesDef } from "~shared/components/charts";

import { MATURITY_LEVEL_KEYS } from "./api/model";

const LEVEL_COLORS = [
  CHART_COLORS.gray,
  CHART_COLORS.blue,
  CHART_COLORS.yellow,
  CHART_COLORS.orange,
  CHART_COLORS.green,
];

/**
 * Presentation config for the five FinOps maturity levels: `key` is both the i18n key
 * suffix (`dashboard:maturity:levels:<key>`) and the numeric field name in the maturity
 * metrics, so the legend, donut, charts and table all stay colour-consistent.
 */
export const MATURITY_LEVELS = MATURITY_LEVEL_KEYS.map((key, level) => ({
  level,
  key,
  color: LEVEL_COLORS[level],
}));

export const MATURITY_COLORS = MATURITY_LEVELS.map((entry) => entry.color);

export const MATURITY_AREA_SERIES: XySeriesDef[] = MATURITY_LEVELS.map((entry) => ({
  field: entry.key,
  name: `Level ${entry.level}`,
  color: entry.color,
  kind: "area",
}));

export const MATURITY_COLUMN_SERIES: XySeriesDef[] = MATURITY_LEVELS.map((entry) => ({
  field: entry.key,
  name: `Level ${entry.level}`,
  color: entry.color,
  kind: "column",
}));

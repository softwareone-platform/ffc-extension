import { CHART_COLORS, XyChartProps, XySeriesDef } from "~shared/components/charts";

import { BillingStatus, CloudProvider, OrganisationStatus } from "./api/model";

/**
 * Canonical chart heights for the dashboard. The scale is intentionally small —
 * if a new value is needed, extend here rather than inlining a magic number.
 */
export const CHART_HEIGHT = { xs: 190, sm: 200, md: 220, lg: 260 } as const;

// === Adoption ===

// Unified status palette across the whole dashboard: Active → green, Terminated → gray,
// Deleted → red (organisation status) and Paid → orange, Trial → yellow (billing status, see
// `BILLING_COLOR`). Keep this mapping consistent anywhere a status is coloured so the colour
// alone tells the user which status they're looking at.
export const STATUS_COLOR: Record<OrganisationStatus, number> = {
  active: CHART_COLORS.green,
  terminated: CHART_COLORS.gray,
  deleted: CHART_COLORS.red,
};

// Billing swatches for the filter multi-select and the Trial vs Paid panel.
export const BILLING_COLOR: Record<BillingStatus, number> = {
  paid: CHART_COLORS.orange,
  trial: CHART_COLORS.yellow,
};

// Provider swatches shown in the filter multi-select. Values mirror `DATASOURCE_PROVIDER_SERIES`
// and `PROVIDER_TREND_SERIES` below.
export const PROVIDER_COLOR: Record<CloudProvider, number> = {
  azure: CHART_COLORS.blue,
  aws: CHART_COLORS.navy,
  gcp: CHART_COLORS.yellow,
};

const STATUS_SERIES: Record<OrganisationStatus, XySeriesDef> = {
  active: { field: "active", name: "Active", color: STATUS_COLOR.active, kind: "line" },
  terminated: {
    field: "terminated",
    name: "Terminated",
    color: STATUS_COLOR.terminated,
    kind: "line",
  },
  deleted: { field: "deleted", name: "Deleted", color: STATUS_COLOR.deleted, kind: "line" },
};

type StatusChartPanes = Required<Pick<XyChartProps, "series" | "lowerSeries">>;

// One entry per pick: a new series array makes XyChart rebuild its amCharts root.
const statusChartPanesByPick = new Map<string, StatusChartPanes>();

/**
 * Active draws alone, and Terminated and Deleted share a pane beneath it on their own scale:
 * next to Active they are too small to read a trend from. Without Active they take the one pane.
 */
export function statusChartPanes(statuses: readonly OrganisationStatus[]): StatusChartPanes {
  const pick = statuses.join();
  const known = statusChartPanesByPick.get(pick);
  if (known) {
    return known;
  }

  const lost = statuses.filter((status) => status !== "active").map((s) => STATUS_SERIES[s]);
  const panes = statuses.includes("active")
    ? { series: [STATUS_SERIES.active], lowerSeries: lost }
    : { series: lost, lowerSeries: [] };
  statusChartPanesByPick.set(pick, panes);
  return panes;
}

export const DATASOURCE_PROVIDER_SERIES: XySeriesDef[] = [
  { field: "azure", name: "Azure", color: CHART_COLORS.blue, kind: "column" },
  { field: "aws", name: "AWS", color: CHART_COLORS.navy, kind: "column" },
  { field: "gcp", name: "GCP", color: CHART_COLORS.yellow, kind: "column" },
];

// Top to bottom; `ink` is the text colour on the band and badge, dark where white would not read.
export const FUNNEL_STAGES = [
  { field: "created", color: CHART_COLORS.blue, ink: "light" },
  { field: "connected", color: CHART_COLORS.green, ink: "light" },
  { field: "dataAvailable", color: CHART_COLORS.yellow, ink: "dark" },
  { field: "active", color: CHART_COLORS.orange, ink: "light" },
] as const;

// Order matches `trialVsPaid.distribution` (Paid first, Trial second).
export const TRIAL_VS_PAID_DONUT_COLORS = [BILLING_COLOR.paid, BILLING_COLOR.trial];

export const TRIAL_VS_PAID_TREND_SERIES: XySeriesDef[] = [
  { field: "paid", name: "Paid", color: BILLING_COLOR.paid, kind: "line" },
  { field: "trial", name: "Trial", color: BILLING_COLOR.trial, kind: "line" },
];

// === Consumption ===

export const SPEND_TREND_SERIES: XySeriesDef[] = [
  { field: "spend", name: "Spend", color: CHART_COLORS.blue, kind: "line" },
];

export const USAGE_COVERAGE_SERIES: XySeriesDef[] = [
  { field: "coverage", name: "Coverage", color: CHART_COLORS.blueLight, kind: "area" },
];

export const PROVIDER_TREND_SERIES: XySeriesDef[] = [
  { field: "azure", name: "Azure spend", color: CHART_COLORS.blue, kind: "area" },
  { field: "aws", name: "AWS spend", color: CHART_COLORS.navy, kind: "area" },
  { field: "gcp", name: "GCP spend", color: CHART_COLORS.yellow, kind: "area" },
];

export const TOP_ORGANIZATIONS_SERIES: XySeriesDef[] = [
  { field: "spend", name: "Monthly spend", color: CHART_COLORS.blue, kind: "column" },
];

export const COVERAGE_DONUT_COLORS = [CHART_COLORS.blue, CHART_COLORS.gray];
export const USAGE_DONUT_COLORS = [CHART_COLORS.navy, CHART_COLORS.gray];

// === Users & Access ===

// One hue, darkest for the most recent login, and a pale neutral for the users gone quiet.
// The fields are `LOGIN_RECENCY`; the donut takes its slices from the same list.
export const LOGIN_RECENCY_SERIES: XySeriesDef[] = [
  { field: "within30Days", name: "Last 30 days", color: CHART_COLORS.navy, kind: "column" },
  { field: "within90Days", name: "31–90 days", color: CHART_COLORS.blue, kind: "column" },
  { field: "within180Days", name: "91–180 days", color: CHART_COLORS.blueLight, kind: "column" },
  {
    field: "inactive",
    name: "Over 180 days or never",
    color: CHART_COLORS.grayLight,
    kind: "column",
  },
];

export const LOGIN_RECENCY_DONUT_COLORS = LOGIN_RECENCY_SERIES.map((series) => series.color);

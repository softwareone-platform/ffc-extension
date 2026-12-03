import { useCallback, useMemo } from "react";

import { AxiosResponse } from "axios";

import { mockResponse } from "~shared/utils/mockResponse";

// Real-API swap seam. `mockResponse(json)` returns the same `AxiosResponse<T>` shape as
// `http<T>({ method: "GET", url })` from `@mpt-extension/sdk` (see useEntitlementsApi.tsx),
// so each getter body is a one-line swap:
//   mockResponse(adoptionMetrics as AdoptionMetrics)
//     → http<AdoptionMetrics>({ method: "GET", url: `/ops/v1/dashboard/adoption?${qs(filters)}` })
// The getter signatures stay stable, so metricsQueries.ts and the tabs don't change.

import { DashboardFilters } from "../components/DashboardFiltersContext";
import { rangeMonths } from "../components/dateRanges";
import adoptionMetrics from "../mock/adoption.json";
import consumptionMetrics from "../mock/consumption.json";
import maturityMetrics from "../mock/maturity.json";
import {
  AdoptionMetrics,
  BILLING_STATUSES,
  BillingStatus,
  CLOUD_PROVIDERS,
  CloudProvider,
  ConsumptionMetrics,
  MaturityMetrics,
  ORGANISATION_STATUSES,
  OrganisationStatus,
} from "./model";

// 600 ms is slow enough that the dashboard loading overlay is visibly present on filter
// changes — demos the "fetching new data" affordance without feeling broken.
const MOCK_DELAY_MS = 600;

// Approximate population share for each dimension. Multiplying selected shares gives a scalar
// that scales every numeric field in the mock responses — enough for a stakeholder demo where
// the whole dashboard visibly reacts to filter changes. Each dimension's shares sum to 1 and
// mirror the mock: 482 / 79 / 44 of 605 orgs, 365 paid / 210 trial of 575 entitlements.
const STATUS_SHARE: Record<OrganisationStatus, number> = {
  active: 0.8,
  terminated: 0.13,
  deleted: 0.07,
};

const BILLING_SHARE: Record<BillingStatus, number> = {
  paid: 0.63,
  trial: 0.37,
};

const PROVIDER_SHARE: Record<CloudProvider, number> = {
  azure: 0.46,
  aws: 0.33,
  gcp: 0.21,
};

// Baseline date-range window used to normalise the mock: the 12 months of the JSON, which
// is what a dashboard with no date range picked shows unscaled.
const BASELINE_MONTHS = 12;

function computeScale(filters: DashboardFilters): number {
  const statusScale =
    filters.statuses.length === 0 || filters.statuses.length === ORGANISATION_STATUSES.length
      ? 1
      : filters.statuses.reduce((sum, status) => sum + STATUS_SHARE[status], 0);
  const billingScale =
    filters.billingStatuses.length === 0 ||
    filters.billingStatuses.length === BILLING_STATUSES.length
      ? 1
      : filters.billingStatuses.reduce((sum, status) => sum + BILLING_SHARE[status], 0);
  const providerScale =
    filters.providers.length === 0 || filters.providers.length === CLOUD_PROVIDERS.length
      ? 1
      : filters.providers.reduce((sum, provider) => sum + PROVIDER_SHARE[provider], 0);
  // Date range scales every numeric field proportionally to its length: a shorter window
  // reads as "less activity", a longer window as "more". `BASELINE_MONTHS` keeps the default
  // range at 1× so the mock numbers match the JSON on first load.
  const dateScale = windowMonths(filters) / BASELINE_MONTHS;
  return statusScale * billingScale * providerScale * dateScale;
}

// Month count of the window the mock scales by: the Created range, the Updated one when
// Created has none, the baseline when neither has. `metricsQueries.ts` keys on the same pick.
function windowMonths(filters: DashboardFilters): number {
  const range = filters.dates.created ?? filters.dates.updated;
  return range ? rangeMonths(range) : BASELINE_MONTHS;
}

// Number of monthly chart points to render — the actual range length, capped at the mock's
// 12-month ceiling. A 1-month range → 1 bar, a 4-month range → 4 bars, 12 months → 12 bars.
function monthWindow(filters: DashboardFilters): number {
  return Math.min(12, windowMonths(filters));
}

// Only genuinely monthly keys — `byLevel` rows use `bucket: "Level N"` and must not be tailed.
const MONTHLY_CATEGORIES = new Set(["month", "period"]);

// Keys that must never be multiplied by the scalar. Covers:
//   `monthOverMonthChange` — signed percent on `monthlySpend`
//   `consumptionCoverage` / `datasourceCoverage` / `usageCoverage` — percent KPIs
//   `coverage` — the whole `consumption.coverage` sub-object (all children are percents) **and**
//                the per-row `{ coverage: 38 }` field inside `usageCoverageTrend`
//   `rows` — per-organisation maturity records; `level` indexes `MATURITY_LEVELS`,
//            `dataSources` is a per-org count, so neither is a population total
// When the walker meets one of these keys it copies the value verbatim instead of recursing.
const NON_SCALED_KEYS = new Set([
  "monthOverMonthChange",
  "consumptionCoverage",
  "datasourceCoverage",
  "usageCoverage",
  "coverage",
  "rows",
]);

// Deeply clone the mock object while multiplying numeric fields by `scale` and tailing monthly
// chart arrays to the last `months` entries. All KPIs/currency values live as raw numbers in
// the mocks now (display formatting is a UI concern), so the walker has one job: scale any
// number it finds that isn't shielded by `NON_SCALED_KEYS`.
function transformMetrics<T>(value: T, scale: number, months: number): T {
  if (typeof value === "number") {
    return Math.round(value * scale) as T;
  }
  if (Array.isArray(value)) {
    const mapped = value.map((item) => transformMetrics(item, scale, months));
    // Monthly chart arrays carry a `month`/`period` key on each row — tail to the
    // requested window so date-range changes visibly redraw.
    const isMonthlySeries =
      mapped.length > 0 &&
      typeof mapped[0] === "object" &&
      mapped[0] !== null &&
      !Array.isArray(mapped[0]) &&
      Object.keys(mapped[0]).some((key) => MONTHLY_CATEGORIES.has(key));
    const sliced = isMonthlySeries ? mapped.slice(-months) : mapped;
    return sliced as unknown as T;
  }
  if (value && typeof value === "object") {
    const out: Record<string, unknown> = {};
    for (const [key, nested] of Object.entries(value)) {
      out[key] = NON_SCALED_KEYS.has(key) ? nested : transformMetrics(nested, scale, months);
    }
    return out as T;
  }
  // Strings (ISO datetimes, category names) pass through unchanged.
  return value;
}

// The status chart shows ratios between Active / Terminated / Deleted — a uniform scale
// multiplier keeps those ratios identical, so the user sees "no change". After the generic
// transform, zero out the slices, monthly bars and per-status KPIs that aren't in the filter
// picks and recompute `total` from the remaining slices, so the chart reacts visibly.
function filterOrgStatusView(data: AdoptionMetrics, filters: DashboardFilters): AdoptionMetrics {
  const orgPicks = filters.statuses;
  // No pick or every status picked → nothing to collapse.
  if (orgPicks.length === 0 || orgPicks.length === ORGANISATION_STATUSES.length) {
    return data;
  }
  const includes = (slice: string) => (orgPicks as readonly string[]).includes(slice.toLowerCase());

  const nextDistribution = data.organizationsOverview.statusDistribution.map((slice) => ({
    ...slice,
    value: includes(slice.category) ? slice.value : 0,
  }));
  const nextTotal = nextDistribution.reduce((sum, slice) => sum + slice.value, 0);

  return {
    ...data,
    organizationsOverview: {
      ...data.organizationsOverview,
      total: nextTotal,
      active: includes("active") ? data.organizationsOverview.active : 0,
      terminated: includes("terminated") ? data.organizationsOverview.terminated : 0,
      deleted: includes("deleted") ? data.organizationsOverview.deleted : 0,
      statusDistribution: nextDistribution,
      byStatus: data.organizationsOverview.byStatus.map((row) => ({
        ...row,
        ...Object.fromEntries(
          ORGANISATION_STATUSES.filter((status) => !includes(status)).map((status) => [status, 0]),
        ),
      })),
    },
  };
}

// The follow-up table lists active organizations only, so an Organisation Status pick without
// "active" empties it; a Billing Status pick keeps the matching trial / paid rows.
function filterNoDatasourceRows(data: AdoptionMetrics, filters: DashboardFilters): AdoptionMetrics {
  const statusAllowsActive = filters.statuses.length === 0 || filters.statuses.includes("active");
  const billingPicks = filters.billingStatuses;
  const rows = statusAllowsActive
    ? data.organizationsWithoutDatasources.filter(
        (row) => billingPicks.length === 0 || billingPicks.includes(row.billingStatus),
      )
    : [];
  return { ...data, organizationsWithoutDatasources: rows };
}

// Top 10 by spend among the picked Organisation Statuses (all statuses when none is picked).
function filterTopSpendRows(data: AdoptionMetrics, filters: DashboardFilters): AdoptionMetrics {
  const picks = filters.statuses;
  const rows = data.topOrganizationsBySpend
    .filter((row) => picks.length === 0 || picks.includes(row.status))
    .sort((a, b) => b.monthlySpend - a.monthlySpend)
    .slice(0, 10);
  return { ...data, topOrganizationsBySpend: rows };
}

// Provider-breakdown views (stacked column, per-provider donut, per-provider trend) share the
// same shape: either a row like `{ period, azure, aws, gcp }` or a slice like
// `{ category: "Azure", value: … }`. Walking the whole payload and zeroing out non-selected
// provider keys makes "pick Azure only" visibly leave Azure as the sole series/slice.
function filterProviderView<T>(data: T, filters: DashboardFilters): T {
  if (filters.providers.length === 0 || filters.providers.length === CLOUD_PROVIDERS.length) {
    return data;
  }
  const picks = new Set<string>(filters.providers);
  return walkProviderView(data, picks) as T;
}

function walkProviderView(value: unknown, picks: Set<string>): unknown {
  if (Array.isArray(value)) {
    return value.map((item) => walkProviderView(item, picks));
  }
  if (value && typeof value === "object") {
    const entries = Object.entries(value as Record<string, unknown>);
    // Distribution slice shape: `{ category, value }` — drop the slice if its category is a
    // provider name that wasn't picked.
    const category = entries.find(([key]) => key === "category")?.[1];
    if (typeof category === "string") {
      const matchedProvider = (CLOUD_PROVIDERS as readonly string[]).find(
        (provider) => provider.toLowerCase() === category.toLowerCase(),
      );
      if (matchedProvider && !picks.has(matchedProvider)) {
        return { ...value, value: 0 };
      }
    }
    const out: Record<string, unknown> = {};
    for (const [key, nested] of entries) {
      // Row shape: `{ period, azure, aws, gcp }` — zero out the per-provider columns the
      // user hasn't selected so stacked bars collapse to the picked providers.
      if ((CLOUD_PROVIDERS as readonly string[]).includes(key) && !picks.has(key)) {
        out[key] = typeof nested === "number" ? 0 : nested;
      } else {
        out[key] = walkProviderView(nested, picks);
      }
    }
    return out;
  }
  return value;
}

// Mirror of `filterOrgStatusView` for the Trial vs Paid panel, driven by the Billing Status
// filter. When the user picks only one billing status, zero out the other series/slice so the
// donut and the monthly trend chart collapse to the picked side.
function filterTrialVsPaidView(data: AdoptionMetrics, filters: DashboardFilters): AdoptionMetrics {
  const billingPicks = filters.billingStatuses;
  if (billingPicks.length === 0 || billingPicks.length === BILLING_STATUSES.length) {
    return data;
  }
  const paidPicked = billingPicks.includes("paid");
  const trialPicked = billingPicks.includes("trial");

  const nextDistribution = data.trialVsPaid.distribution.map((slice) => {
    const key = slice.category.toLowerCase();
    const visible = (key === "paid" && paidPicked) || (key === "trial" && trialPicked);
    return { ...slice, value: visible ? slice.value : 0 };
  });

  const nextTrend = data.trialVsPaid.monthlyTrend.map((row) => ({
    ...row,
    paid: paidPicked ? row.paid : 0,
    trial: trialPicked ? row.trial : 0,
  }));

  return {
    ...data,
    trialVsPaid: {
      ...data.trialVsPaid,
      paid: paidPicked ? data.trialVsPaid.paid : 0,
      trial: trialPicked ? data.trialVsPaid.trial : 0,
      distribution: nextDistribution,
      monthlyTrend: nextTrend,
    },
  };
}

// Applied in order after scaling; each narrows one panel to the sidebar filters.
const ADOPTION_VIEWS: ((data: AdoptionMetrics, filters: DashboardFilters) => AdoptionMetrics)[] = [
  filterOrgStatusView,
  filterTrialVsPaidView,
  filterProviderView,
  filterNoDatasourceRows,
  filterTopSpendRows,
];

export function useDashboardApi() {
  const getAdoptionMetrics = useCallback(
    (filters: DashboardFilters): Promise<AxiosResponse<AdoptionMetrics>> => {
      const scaled = transformMetrics(
        adoptionMetrics as AdoptionMetrics,
        computeScale(filters),
        monthWindow(filters),
      );
      const filtered = ADOPTION_VIEWS.reduce((data, view) => view(data, filters), scaled);
      return mockResponse(filtered, MOCK_DELAY_MS);
    },
    [],
  );

  const getConsumptionMetrics = useCallback(
    (filters: DashboardFilters): Promise<AxiosResponse<ConsumptionMetrics>> => {
      const scaled = transformMetrics(
        consumptionMetrics as ConsumptionMetrics,
        computeScale(filters),
        monthWindow(filters),
      );
      return mockResponse(filterProviderView(scaled, filters), MOCK_DELAY_MS);
    },
    [],
  );

  const getMaturityMetrics = useCallback(
    (filters: DashboardFilters): Promise<AxiosResponse<MaturityMetrics>> =>
      mockResponse(
        transformMetrics(
          maturityMetrics as MaturityMetrics,
          computeScale(filters),
          monthWindow(filters),
        ),
        MOCK_DELAY_MS,
      ),
    [],
  );

  return useMemo(
    () => ({ getAdoptionMetrics, getConsumptionMetrics, getMaturityMetrics }),
    [getAdoptionMetrics, getConsumptionMetrics, getMaturityMetrics],
  );
}

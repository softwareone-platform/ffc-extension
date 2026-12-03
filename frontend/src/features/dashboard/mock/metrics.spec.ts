import {
  CLOUD_PROVIDERS,
  MATURITY_LEVEL_KEYS,
  MetricPoint,
  ORGANISATION_STATUSES,
} from "../api/model";
import { DashboardFilters } from "../components/DashboardFiltersContext";
import { buildAdoptionMetrics } from "./adoptionMetrics";
import { buildConsumptionMetrics } from "./consumptionMetrics";
import { buildMaturityMetrics } from "./maturityMetrics";
import { filterOrganizations, MONTHS, ORGANIZATIONS } from "./organizations";

const NOTHING: DashboardFilters = { dates: {}, statuses: [], billingStatuses: [], providers: [] };
const YEAR_2026 = { from: new Date(2026, 0, 1), to: new Date(2026, 11, 31) };
const LONG_AGO = { from: new Date(2001, 0, 1), to: new Date(2001, 0, 31) };

// Every card must agree with every other under any pick, so each invariant runs under all of these.
const PICKS: [string, DashboardFilters][] = [
  ["nothing picked", NOTHING],
  ["two statuses", { ...NOTHING, statuses: ["active", "terminated"] }],
  ["one billing status", { ...NOTHING, billingStatuses: ["paid"] }],
  ["two providers", { ...NOTHING, providers: ["aws", "gcp"] }],
  ["a created range", { ...NOTHING, dates: { created: YEAR_2026 } }],
  [
    "a pick of every filter",
    {
      dates: { created: YEAR_2026, updated: YEAR_2026 },
      statuses: ["active"],
      billingStatuses: ["trial"],
      providers: ["azure"],
    },
  ],
  ["picks that match no organization", { ...NOTHING, dates: { created: LONG_AGO } }],
];

const tail = (rows: MetricPoint[]) => rows[rows.length - 1];
const sumOf = (row: MetricPoint, keys: readonly string[]) =>
  keys.reduce((sum, key) => sum + Number(row[key]), 0);
const valuesOf = (slices: { value: number }[]) => slices.map(({ value }) => value);
const total = (values: number[]) => values.reduce((sum, value) => sum + value, 0);

describe.each(PICKS)("the dashboard metrics with %s", (_name, filters) => {
  const organizations = filterOrganizations(filters);
  const adoption = buildAdoptionMetrics(filters);
  const consumption = buildConsumptionMetrics(filters);
  const maturity = buildMaturityMetrics(filters);

  it("counts the same organizations on every tab", () => {
    expect(adoption.organizationsOverview.total).toBe(organizations.length);
    expect(tail(adoption.adoptionFunnel).created).toBe(organizations.length);
    expect(total(valuesOf(consumption.coverageDistribution))).toBe(organizations.length);
    expect(total(valuesOf(consumption.usageDistribution))).toBe(organizations.length);
    expect(maturity.rows).toHaveLength(organizations.length);
    expect(total(valuesOf(maturity.distribution))).toBe(organizations.length);
  });

  it("draws every trend over the same twelve months", () => {
    const trends = [
      adoption.organizationsOverview.byStatus,
      adoption.adoptionFunnel,
      adoption.trialVsPaid.monthlyTrend,
      consumption.spendTrend,
      consumption.usageCoverageTrend,
      consumption.providerTrend,
      maturity.progression,
    ];

    expect(trends.map((rows) => rows.map(({ month }) => month))).toEqual(trends.map(() => MONTHS));
    expect(adoption.datasources.byProvider.map(({ period }) => period)).toEqual(MONTHS);
  });

  it("ends the status bars on the status tiles", () => {
    const { active, terminated, deleted, byStatus, statusDistribution } =
      adoption.organizationsOverview;

    expect(tail(byStatus)).toMatchObject({ active, terminated, deleted });
    expect(valuesOf(statusDistribution)).toEqual([active, terminated, deleted]);
    expect(active + terminated + deleted).toBe(organizations.length);
  });

  it("ends the trial and paid lines on the trial and paid tiles", () => {
    const { paid, trial, monthlyTrend, distribution } = adoption.trialVsPaid;

    expect(tail(monthlyTrend)).toMatchObject({ paid, trial });
    expect(valuesOf(distribution)).toEqual([paid, trial]);
    expect(paid + trial).toBe(organizations.length);
  });

  it("splits the organizations into with and without datasources", () => {
    const { datasourceCount, orgsWithDatasources, orgsWithoutDatasources, byProvider } =
      adoption.datasources;

    expect(orgsWithDatasources + orgsWithoutDatasources).toBe(organizations.length);
    expect(sumOf(tail(byProvider), CLOUD_PROVIDERS)).toBe(datasourceCount);
    expect(tail(adoption.adoptionFunnel).connected).toBe(orgsWithDatasources);
    expect(valuesOf(consumption.coverageDistribution)).toEqual([
      orgsWithDatasources,
      orgsWithoutDatasources,
    ]);
  });

  it("reports the last month of the spend trend as the current month", () => {
    const { currentMonth, previousMonth } = consumption.monthlySpend;

    expect(tail(consumption.spendTrend).spend).toBe(currentMonth);
    expect(consumption.spendTrend[MONTHS.length - 2].spend).toBe(previousMonth);
    expect(total(valuesOf(consumption.providerDistribution))).toBe(currentMonth);
    expect(sumOf(tail(consumption.providerTrend), CLOUD_PROVIDERS)).toBe(currentMonth);
  });

  it("ranks the same organizations by spend on both tabs", () => {
    expect(
      adoption.topOrganizationsBySpend.map((row) => [row.organizationName, row.monthlySpend]),
    ).toEqual(consumption.topOrganizations.map((row) => [row.organization, row.spend]));
  });

  it("ends the maturity progression on the level distribution", () => {
    const levels = valuesOf(maturity.distribution);

    expect(MATURITY_LEVEL_KEYS.map((key) => tail(maturity.progression)[key])).toEqual(levels);
    expect(
      MATURITY_LEVEL_KEYS.map((key) => total(maturity.byLevel.map((row) => Number(row[key])))),
    ).toEqual(levels);
    expect(
      MATURITY_LEVEL_KEYS.map(
        (_key, level) => maturity.rows.filter((row) => row.level === level).length,
      ),
    ).toEqual(levels);
  });
});

describe("the dashboard metrics reacting to a pick", () => {
  it("draws no bar for a status that is not picked", () => {
    const { byStatus } = buildAdoptionMetrics({
      ...NOTHING,
      statuses: ["terminated"],
    }).organizationsOverview;

    expect(total(byStatus.map((row) => Number(row.active) + Number(row.deleted)))).toBe(0);
    expect(total(byStatus.map((row) => Number(row.terminated)))).toBeGreaterThan(0);
  });

  it("draws no line for a billing status that is not picked", () => {
    const { monthlyTrend } = buildAdoptionMetrics({
      ...NOTHING,
      billingStatuses: ["paid"],
    }).trialVsPaid;

    expect(total(monthlyTrend.map((row) => Number(row.trial)))).toBe(0);
    expect(total(monthlyTrend.map((row) => Number(row.paid)))).toBeGreaterThan(0);
  });

  it("counts datasources and spend on the picked providers only", () => {
    const filters: DashboardFilters = { ...NOTHING, providers: ["azure"] };
    const adoption = buildAdoptionMetrics(filters);
    const consumption = buildConsumptionMetrics(filters);

    expect(tail(adoption.datasources.byProvider)).toMatchObject({ aws: 0, gcp: 0 });
    expect(tail(consumption.providerTrend)).toMatchObject({ aws: 0, gcp: 0 });
    expect(adoption.datasources.orgsWithoutDatasources).toBe(0);
    expect(consumption.monthlySpend.currentMonth).toBeGreaterThan(0);
    expect(consumption.monthlySpend.currentMonth).toBeLessThan(
      buildConsumptionMetrics(NOTHING).monthlySpend.currentMonth,
    );
  });

  it("lists only active organizations as waiting for a datasource", () => {
    const { organizationsWithoutDatasources } = buildAdoptionMetrics(NOTHING);
    const expected = ORGANIZATIONS.filter(
      ({ status, datasources }) => status === "active" && datasources.length === 0,
    );

    expect(organizationsWithoutDatasources.map(({ id }) => id)).toEqual(
      expected.map(({ id }) => id),
    );
  });

  it("ranks at most ten organizations by spend, highest first", () => {
    const spends = buildAdoptionMetrics(NOTHING).topOrganizationsBySpend.map(
      ({ monthlySpend }) => monthlySpend,
    );

    expect(spends).toHaveLength(10);
    expect(spends).toEqual([...spends].sort((a, b) => b - a));
  });

  it("reports no change and no coverage when no organization matches", () => {
    const consumption = buildConsumptionMetrics({ ...NOTHING, dates: { created: LONG_AGO } });

    expect(consumption.monthlySpend).toEqual({
      currentMonth: 0,
      previousMonth: 0,
      monthOverMonthChange: 0,
    });
    expect(consumption.coverage).toEqual({
      consumptionCoverage: 0,
      datasourceCoverage: 0,
      usageCoverage: 0,
    });
    expect(consumption.topOrganizations).toEqual([]);
  });

  it("counts every status when all of them are picked, as when none is", () => {
    expect(buildAdoptionMetrics({ ...NOTHING, statuses: [...ORGANISATION_STATUSES] })).toEqual(
      buildAdoptionMetrics(NOTHING),
    );
  });
});

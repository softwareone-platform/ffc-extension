import { render, screen } from "@testing-library/react";

import { makeDashboardFilters } from "~test-utils";
import {
  mockDonutChart,
  mockDonutChartModule,
  mockXyChart,
  mockXyChartModule,
} from "~test-utils/mocks/chartWrappers";
import { mockDesignSystemCard } from "~test-utils/mocks/designSystemCard";
import { mockKpiTile, mockKpiTileModule } from "~test-utils/mocks/kpiTile";

import type { useConsumptionMetricsApi } from "../api";
import { buildConsumptionMetrics } from "../mock/consumptionMetrics";
import { ConsumptionTab } from "./ConsumptionTab";

type ConsumptionQuery = ReturnType<typeof useConsumptionMetricsApi>;

const mockUseConsumptionMetricsApi = jest.fn() as jest.MockedFunction<
  typeof useConsumptionMetricsApi
>;

jest.mock("@swo/design-system/card", () => mockDesignSystemCard);
jest.mock("~shared/components/charts/XyChart", () => mockXyChartModule);
jest.mock("~shared/components/charts/DonutChart", () => mockDonutChartModule);
jest.mock("~shared/components/panel/KpiTile", () => mockKpiTileModule);
jest.mock("../api/metricsQueries", () => ({
  useConsumptionMetricsApi: () => mockUseConsumptionMetricsApi(),
}));

const METRICS = buildConsumptionMetrics(makeDashboardFilters());

function renderTab(monthlySpend = METRICS.monthlySpend) {
  mockUseConsumptionMetricsApi.mockReturnValue({
    data: { ...METRICS, monthlySpend },
  } as ConsumptionQuery);
  render(<ConsumptionTab />);
}

const tile = (label: string) =>
  mockKpiTile.mock.calls.map(([props]) => props).find((props) => props.label === label);

describe("ConsumptionTab", () => {
  it("shows nothing until the metrics arrive", () => {
    mockUseConsumptionMetricsApi.mockReturnValue({ data: undefined } as ConsumptionQuery);

    render(<ConsumptionTab />);

    expect(screen.queryByRole("heading")).not.toBeInTheDocument();
  });

  it("shows the month's spend in dollars", () => {
    renderTab({ currentMonth: 400280, previousMonth: 375200, monthOverMonthChange: 6.7 });

    expect(tile("monthlySpend:currentMonth")).toMatchObject({ value: "$400,280" });
    expect(tile("monthlySpend:previousMonth")).toMatchObject({ value: "$375,200" });
  });

  it.each([
    [6.7, "+6.7%", "up"],
    [0, "0.0%", "up"],
    [-1.25, "-1.3%", "down"],
  ])("shows a month-over-month change of %d as %s, going %s", (change, value, trend) => {
    renderTab({ currentMonth: 1, previousMonth: 1, monthOverMonthChange: change });

    expect(tile("monthlySpend:change")).toMatchObject({ value, trend });
  });

  it("shows each coverage as a percentage", () => {
    renderTab();

    expect(tile("coverage:usageCoverage")).toMatchObject({
      value: `${METRICS.coverage.usageCoverage}%`,
    });
  });

  it("draws the spend trend and the provider split from the metrics", () => {
    renderTab();

    expect(mockXyChart).toHaveBeenCalledWith(expect.objectContaining({ data: METRICS.spendTrend }));
    expect(mockDonutChart).toHaveBeenCalledWith(
      expect.objectContaining({ data: METRICS.providerDistribution }),
    );
  });
});

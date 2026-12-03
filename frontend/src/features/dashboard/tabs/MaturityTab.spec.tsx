import { render, screen } from "@testing-library/react";

import { makeDashboardFilters } from "~test-utils";
import {
  mockDonutChart,
  mockDonutChartModule,
  mockXyChartModule,
} from "~test-utils/mocks/chartWrappers";
import { mockDesignSystemCard } from "~test-utils/mocks/designSystemCard";

import type { MaturityRow, useMaturityMetricsApi } from "../api";
import { buildMaturityMetrics } from "../mock/maturityMetrics";
import { MaturityTab } from "./MaturityTab";

type MaturityQuery = ReturnType<typeof useMaturityMetricsApi>;

const mockUseMaturityMetricsApi = jest.fn() as jest.MockedFunction<typeof useMaturityMetricsApi>;

jest.mock("@swo/design-system/card", () => mockDesignSystemCard);
jest.mock("~shared/components/charts/XyChart", () => mockXyChartModule);
jest.mock("~shared/components/charts/DonutChart", () => mockDonutChartModule);
jest.mock("../api/metricsQueries", () => ({
  useMaturityMetricsApi: () => mockUseMaturityMetricsApi(),
}));
jest.mock("./MaturityGrid", () => ({
  MaturityGrid: ({ rows }: { rows: MaturityRow[] }) => <output>{`${rows.length} rows`}</output>,
}));

const METRICS = buildMaturityMetrics(makeDashboardFilters());

describe("MaturityTab", () => {
  it("shows nothing until the metrics arrive", () => {
    mockUseMaturityMetricsApi.mockReturnValue({ data: undefined } as MaturityQuery);

    render(<MaturityTab />);

    expect(screen.queryByRole("heading")).not.toBeInTheDocument();
  });

  it("names every level in the legend of both charts", () => {
    mockUseMaturityMetricsApi.mockReturnValue({ data: METRICS } as MaturityQuery);

    render(<MaturityTab />);

    expect(screen.getAllByText("0: registered")).toHaveLength(2);
    expect(screen.getAllByText("4: operationalized")).toHaveLength(2);
  });

  it("draws the level split and lists every organization", () => {
    mockUseMaturityMetricsApi.mockReturnValue({ data: METRICS } as MaturityQuery);

    render(<MaturityTab />);

    expect(mockDonutChart).toHaveBeenCalledWith(
      expect.objectContaining({ data: METRICS.distribution }),
    );
    expect(screen.getByText(`${METRICS.rows.length} rows`)).toBeInTheDocument();
  });
});

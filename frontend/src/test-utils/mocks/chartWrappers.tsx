import type { DonutChartProps, XyChartProps } from "~shared/components/charts";

export const mockXyChart = jest.fn() as jest.MockedFunction<(props: XyChartProps) => void>;
export const mockDonutChart = jest.fn() as jest.MockedFunction<(props: DonutChartProps) => void>;

// The real wrappers draw on a canvas through amCharts, which jsdom cannot run.
export const mockXyChartModule = {
  XyChart: (props: XyChartProps) => {
    mockXyChart(props);
    return <div data-testid="xy-chart" />;
  },
};

export const mockDonutChartModule = {
  DonutChart: (props: DonutChartProps) => {
    mockDonutChart(props);
    return <div data-testid="donut-chart" />;
  },
};

import { statusChartPanes } from "./chartConfig";

describe("statusChartPanes", () => {
  it("returns the same arrays for the same picks, so the chart is not rebuilt", () => {
    const first = statusChartPanes(["active", "deleted"]);
    const second = statusChartPanes(["active", "deleted"]);

    expect(second.series).toBe(first.series);
    expect(second.lowerSeries).toBe(first.lowerSeries);
  });

  it("leaves the lower pane empty when Active is the only pick", () => {
    expect(statusChartPanes(["active"]).lowerSeries).toEqual([]);
  });
});

import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";

import { organizationsWithFilters } from "~organizations/list/filteredListLink";
import {
  mockDonutChartModule,
  mockXyChart,
  mockXyChartModule,
} from "~test-utils/mocks/chartWrappers";
import { mockDesignSystemButton } from "~test-utils/mocks/designSystemButton";
import { mockDesignSystemCard } from "~test-utils/mocks/designSystemCard";
import { mockFormatDateModule } from "~test-utils/mocks/formatDate";
import { mockKpiTile, mockKpiTileModule } from "~test-utils/mocks/kpiTile";

import type { useAdoptionMetricsApi } from "../api";
import { DashboardFilters, DashboardFiltersContext } from "../components/DashboardFiltersContext";
import { buildAdoptionMetrics } from "../mock/adoptionMetrics";
import { AdoptionTab } from "./AdoptionTab";

type AdoptionQuery = ReturnType<typeof useAdoptionMetricsApi>;

const mockUseAdoptionMetricsApi = jest.fn() as jest.MockedFunction<typeof useAdoptionMetricsApi>;

jest.mock("@swo/design-system/button", () => mockDesignSystemButton);
jest.mock("@swo/design-system/card", () => mockDesignSystemCard);
// The real icon sets state after it mounts, outside the render the spec waits for.
jest.mock("@swo/design-system/icon", () => ({ Icon: () => null }));
jest.mock("~shared/hooks/useFormatDate", () => mockFormatDateModule);
jest.mock("~shared/components/charts/XyChart", () => mockXyChartModule);
jest.mock("~shared/components/charts/DonutChart", () => mockDonutChartModule);
jest.mock("~shared/components/panel/KpiTile", () => mockKpiTileModule);
jest.mock("../api/metricsQueries", () => ({
  useAdoptionMetricsApi: () => mockUseAdoptionMetricsApi(),
}));
jest.mock("./NoDatasourcesGrid", () => ({ NoDatasourcesGrid: () => null }));
jest.mock("./TopSpendGrid", () => ({ TopSpendGrid: () => null }));

const NOTHING: DashboardFilters = { dates: {}, statuses: [], billingStatuses: [], providers: [] };

function renderWith(filters: DashboardFilters, data: AdoptionQuery["data"]) {
  mockUseAdoptionMetricsApi.mockReturnValue({ data } as AdoptionQuery);
  render(
    <MemoryRouter>
      <DashboardFiltersContext.Provider
        value={{ filters, setFilters: jest.fn(), resetFilters: jest.fn() }}
      >
        <AdoptionTab />
      </DashboardFiltersContext.Provider>
    </MemoryRouter>,
  );
}

function renderTab(
  picks: Partial<DashboardFilters> = {},
  change: Partial<AdoptionQuery["data"]> = {},
) {
  const filters = { ...NOTHING, ...picks };
  const data = { ...buildAdoptionMetrics(filters), ...change };
  renderWith(filters, data);
  return { filters, data };
}

const tileLabels = () => mockKpiTile.mock.calls.map(([props]) => props.label);
const tile = (label: string) =>
  mockKpiTile.mock.calls.map(([props]) => props).find((props) => props.label === label);
const legendNames = () => screen.getAllByRole("listitem").map((item) => item.textContent);

describe("AdoptionTab", () => {
  it("shows nothing until the metrics arrive", () => {
    renderWith(NOTHING, undefined);

    expect(screen.queryByRole("heading")).not.toBeInTheDocument();
  });

  it("shows a tile for every status when none is picked", () => {
    const { data } = renderTab();

    expect(tileLabels()).toEqual(
      expect.arrayContaining(["overview:active", "overview:terminated", "overview:deleted"]),
    );
    expect(tile("overview:active")).toMatchObject({
      value: String(data.organizationsOverview.active),
    });
  });

  it("shows a tile for the picked statuses only", () => {
    renderTab({ statuses: ["terminated"] });

    expect(tileLabels()).toContain("overview:terminated");
    expect(tileLabels()).not.toContain("overview:active");
    expect(tileLabels()).not.toContain("overview:deleted");
  });

  it("lists every status in the legend under the status chart when none is picked", () => {
    renderTab();

    expect(legendNames()).toEqual(
      expect.arrayContaining(["overview:active", "overview:terminated", "overview:deleted"]),
    );
  });

  it("lists the picked statuses only in the legend under the status chart", () => {
    renderTab({ statuses: ["terminated"] });

    expect(legendNames()).toContain("overview:terminated");
    expect(legendNames()).not.toContain("overview:active");
    expect(legendNames()).not.toContain("overview:deleted");
  });

  it("links a status tile to the Organizations list on that status and the other picks", () => {
    const { filters } = renderTab({ billingStatuses: ["paid"] });

    expect(tile("overview:terminated")).toMatchObject({
      linkTo: organizationsWithFilters({ ...filters, statuses: ["terminated"] }, "viewTitle"),
    });
  });

  it("links the without-datasources tile to the organizations that have none", () => {
    const { filters } = renderTab();

    expect(tile("datasources:orgsWithoutDatasources")).toMatchObject({
      linkTo: organizationsWithFilters({ ...filters, datasources: "none" }, "viewTitle"),
      tag: "mockTag",
    });
  });

  it("draws Active from the monthly counts, with Terminated and Deleted in a pane beneath", () => {
    const { data } = renderTab();

    expect(mockXyChart).toHaveBeenCalledWith(
      expect.objectContaining({
        data: data.organizationsOverview.byStatus,
        series: [expect.objectContaining({ field: "active" })],
        lowerSeries: [
          expect.objectContaining({ field: "terminated" }),
          expect.objectContaining({ field: "deleted" }),
        ],
      }),
    );
  });

  it("draws the picked statuses on one pane when Active is not among them", () => {
    const { data } = renderTab({ statuses: ["terminated"] });

    expect(mockXyChart).toHaveBeenCalledWith(
      expect.objectContaining({
        data: data.organizationsOverview.byStatus,
        series: [expect.objectContaining({ field: "terminated" })],
        lowerSeries: [],
      }),
    );
  });

  it("links only the spend table's header to the Organizations list, the tiles link the rest", () => {
    renderTab();

    expect(screen.getAllByRole("button", { name: "showInOrganizations" })).toHaveLength(1);
  });

  it("offers every organization without datasources when the table has rows", () => {
    renderTab();

    expect(screen.getByRole("button", { name: /noDatasources:showAll/ })).toBeInTheDocument();
  });

  it("offers nothing more when no organization is without datasources", () => {
    renderTab({}, { organizationsWithoutDatasources: [] });

    expect(screen.queryByRole("button", { name: /noDatasources:showAll/ })).not.toBeInTheDocument();
  });
});

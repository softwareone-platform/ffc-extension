import { render, screen } from "@testing-library/react";

import { useFixedT } from "~shared/hooks/useFixedT";
import { makeDashboardFilters } from "~test-utils";
import {
  mockDonutChart,
  mockDonutChartModule,
  mockXyChart,
  mockXyChartModule,
} from "~test-utils/mocks/chartWrappers";
import { mockDesignSystemCard } from "~test-utils/mocks/designSystemCard";
import { mockFixedT } from "~test-utils/mocks/fixedT";
import { mockRouteGuard, mockRouteGuardModule } from "~test-utils/mocks/routeGuard";

import { ACCESS_TAB_ROLES } from "../accessRoles";
import { AccessMetrics, type useAccessMetricsApi } from "../api";
import { LOGIN_RECENCY_SERIES } from "../chartConfig";
import { buildAccessMetrics } from "../mock/accessMetrics";
import { AccessTab } from "./AccessTab";

type AccessQuery = ReturnType<typeof useAccessMetricsApi>;

const mockUseAccessMetricsApi = jest.fn() as jest.MockedFunction<typeof useAccessMetricsApi>;

jest.mock("@swo/design-system/card", () => mockDesignSystemCard);
jest.mock("~shared/components/charts/XyChart", () => mockXyChartModule);
jest.mock("~shared/components/charts/DonutChart", () => mockDonutChartModule);
jest.mock("~shared/components/RouteGuard", () => mockRouteGuardModule);
jest.mock("../api/metricsQueries", () => ({
  useAccessMetricsApi: () => mockUseAccessMetricsApi(),
}));
jest.mock("./AccessUsersGrid", () => ({ AccessUsersGrid: () => null }));

const METRICS = buildAccessMetrics(makeDashboardFilters());

const ACTIVITY = { last30Days: 30, last90Days: 50, last180Days: 80, never: 20, users: 200 };

function renderTab(change?: Partial<AccessMetrics>) {
  const data = change && { ...METRICS, ...change };
  mockUseAccessMetricsApi.mockReturnValue({ data } as AccessQuery);
  render(<AccessTab />);
}

/** The figure list as rows of label, number and share: each term has two definitions. */
function figures() {
  const values = screen.getAllByRole("definition").map((cell) => cell.textContent);
  return screen
    .getAllByRole("term")
    .map((term, row) => [term.textContent, values[row * 2], values[row * 2 + 1]]);
}

describe("AccessTab", () => {
  beforeEach(() => {
    // The share's percent is an interpolation the identity translator drops.
    mockFixedT(jest.mocked(useFixedT), (key, params) =>
      params ? `${key} ${params.percent}` : key,
    );
  });

  it("shows nothing until the metrics arrive", () => {
    renderTab();

    expect(screen.queryByRole("heading")).not.toBeInTheDocument();
  });

  it("opens to the roles that may see users by name", () => {
    renderTab({});

    expect(mockRouteGuard).toHaveBeenCalledWith({ allowedRoles: ACCESS_TAB_ROLES });
  });

  it("lists each login window, the users who never logged in and all users with their share", () => {
    renderTab({ userActivity: ACTIVITY });

    expect(figures()).toEqual([
      ["last30Days", "30", "share 15"],
      ["last90Days", "50", "share 25"],
      ["last180Days", "80", "share 40"],
      ["never", "20", "share 10"],
      ["users", "200", "share 100"],
    ]);
  });

  it("shows a share of zero when there are no users", () => {
    renderTab({
      userActivity: { last30Days: 0, last90Days: 0, last180Days: 0, never: 0, users: 0 },
    });

    expect(figures().map(([, , share]) => share)).toEqual(Array(5).fill("share 0"));
  });

  it("splits all users by their most recent login, each counted once", () => {
    renderTab({ userActivity: ACTIVITY });

    expect(mockDonutChart.mock.lastCall![0]).toMatchObject({
      data: [
        { category: "Last 30 days", value: 30 },
        { category: "31–90 days", value: 20 },
        { category: "91–180 days", value: 30 },
        { category: "Over 180 days or never", value: 120 },
      ],
      centerLabel: { value: "200", caption: "users" },
    });
  });

  it("stacks each top organization's users by their most recent login", () => {
    renderTab({
      topOrganizationsByActiveUsers: [
        {
          id: "FORG-1",
          organizationName: "First",
          users: 9,
          never: 1,
          last30Days: 4,
          last90Days: 6,
          last180Days: 8,
        },
      ],
    });

    expect(mockXyChart.mock.lastCall![0]).toMatchObject({
      series: LOGIN_RECENCY_SERIES,
      horizontal: true,
      stacked: true,
      data: [
        { organization: "First", within30Days: 4, within90Days: 2, within180Days: 2, inactive: 1 },
      ],
    });
  });
});

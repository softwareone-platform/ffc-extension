import { screen, waitFor } from "@testing-library/react";

import { renderWithRouter } from "~test-utils";
import { mockRouteGuard, mockRouteGuardModule } from "~test-utils/mocks/routeGuard";

import { ActivityLog } from "./ActivityLog";

jest.mock("~shared/components/RouteGuard", () => mockRouteGuardModule);

jest.mock("~features/activities/list/ActivitiesGrid", () => ({
  ActivityGrid: () => <div data-testid="activities-grid" />,
}));

jest.mock("./details/DetailsContent", () => ({
  ActivityDetailsContent: () => <div data-testid="activity-details-content" />,
}));

function renderActivityLog(initialUrl: string) {
  return renderWithRouter(<ActivityLog />, { initialUrl, routePath: "/activities/*" });
}

describe("ActivityLog router", () => {
  it("restricts the route tree to admins", async () => {
    renderActivityLog("/activities");

    await waitFor(() => expect(mockRouteGuard).toHaveBeenCalledWith({ allowedRoles: ["admin"] }));
  });

  it("renders the activities grid at the index route", async () => {
    renderActivityLog("/activities");

    expect(await screen.findByTestId("activities-grid")).toBeInTheDocument();
    expect(screen.queryByTestId("activity-details-content")).not.toBeInTheDocument();
  });

  it("renders the activity details on an activity route", async () => {
    renderActivityLog("/activities/act-1");

    expect(await screen.findByTestId("activity-details-content")).toBeInTheDocument();
    expect(screen.queryByTestId("activities-grid")).not.toBeInTheDocument();
  });
});

import type { ComponentProps } from "react";

import { screen } from "@testing-library/react";

import type { useActivityDetailsApi } from "~activities/api";
import type { ActivityHighlights } from "~activities/components/ActivityHighlights";
import { makeActivity, renderWithRouter } from "~test-utils";

import type { ChangeRecordsGrid } from "./change-records/ChangeRecordsGrid";
import { ActivityDetailsContent } from "./DetailsContent";

type MockHighlightsProps = ComponentProps<typeof ActivityHighlights>;
type MockChangeRecordsGridProps = ComponentProps<typeof ChangeRecordsGrid>;
type UseActivityDetailsApiResult = ReturnType<typeof useActivityDetailsApi>;

const mockUseActivityDetailsApi = jest.fn() as jest.MockedFunction<typeof useActivityDetailsApi>;
const mockHighlights = jest.fn() as jest.MockedFunction<(props: MockHighlightsProps) => void>;
const mockChangeRecordsGrid = jest.fn() as jest.MockedFunction<
  (props: MockChangeRecordsGridProps) => void
>;

jest.mock("../api", () => ({
  useActivityDetailsApi: (id: string | undefined) => mockUseActivityDetailsApi(id),
}));

jest.mock("../components/ActivityHighlights", () => ({
  ActivityHighlights: (props: MockHighlightsProps) => {
    mockHighlights(props);
    return <div data-testid="activity-highlights" />;
  },
}));

jest.mock("./change-records/ChangeRecordsGrid", () => ({
  ChangeRecordsGrid: (props: MockChangeRecordsGridProps) => {
    mockChangeRecordsGrid(props);
    return <div data-testid="change-records-grid" />;
  },
}));

function primeActivity(activity: ReturnType<typeof makeActivity> | undefined) {
  mockUseActivityDetailsApi.mockReturnValue({
    data: activity,
  } as unknown as UseActivityDetailsApiResult);
}

function renderDetails() {
  renderWithRouter(<ActivityDetailsContent />, {
    initialUrl: "/activities/act-1",
    routePath: "/activities/:activityId",
  });
}

describe("ActivityDetailsContent", () => {
  it("fetches the activity from the route param", () => {
    primeActivity(undefined);

    renderDetails();

    expect(mockUseActivityDetailsApi).toHaveBeenCalledWith("act-1");
  });

  it("renders the highlights and change records of the loaded activity", () => {
    const activity = makeActivity({ id: "act-1" });
    primeActivity(activity);

    renderDetails();

    expect(mockHighlights).toHaveBeenCalledWith({ activity });
    expect(mockChangeRecordsGrid).toHaveBeenCalledWith({ activity });
  });

  it("omits the highlights while the activity is loading", () => {
    primeActivity(undefined);

    renderDetails();

    expect(screen.queryByTestId("activity-highlights")).not.toBeInTheDocument();
    expect(screen.getByTestId("change-records-grid")).toBeInTheDocument();
  });
});

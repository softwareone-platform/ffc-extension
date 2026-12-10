import type { ComponentProps } from "react";

import { screen } from "@testing-library/react";

import type { useActivityDetailsApi } from "~activities/api";
import type { ActivityHighlights } from "~activities/components/ActivityHighlights";
import { makeActivity, renderWithRouter } from "~test-utils";

import type { ChangeRecordsGrid } from "./change-records/ChangeRecordsGrid";
import { ActivityDetailsContent } from "./DetailsContent";
import type { ActivityNotes } from "./notes/ActivityNotes";

type MockHighlightsProps = ComponentProps<typeof ActivityHighlights>;
type MockActivityNotesProps = ComponentProps<typeof ActivityNotes>;
type MockChangeRecordsGridProps = ComponentProps<typeof ChangeRecordsGrid>;
type UseActivityDetailsApiResult = ReturnType<typeof useActivityDetailsApi>;

const mockUseActivityDetailsApi = jest.fn() as jest.MockedFunction<typeof useActivityDetailsApi>;
const mockHighlights = jest.fn() as jest.MockedFunction<(props: MockHighlightsProps) => void>;
const mockActivityNotes = jest.fn() as jest.MockedFunction<(props: MockActivityNotesProps) => void>;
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

jest.mock("./notes/ActivityNotes", () => ({
  ActivityNotes: (props: MockActivityNotesProps) => {
    mockActivityNotes(props);
    return <div data-testid="activity-notes" />;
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

  it("renders the highlights, notes and change records of the loaded activity", () => {
    const activity = makeActivity({ id: "act-1" });
    primeActivity(activity);

    renderDetails();

    expect(mockHighlights).toHaveBeenCalledWith({ activity });
    expect(mockActivityNotes).toHaveBeenCalledWith({ activity });
    expect(mockChangeRecordsGrid).toHaveBeenCalledWith({ activity });
  });

  it("omits the highlights and notes while the activity is loading", () => {
    primeActivity(undefined);

    renderDetails();

    expect(screen.queryByTestId("activity-highlights")).not.toBeInTheDocument();
    expect(screen.queryByTestId("activity-notes")).not.toBeInTheDocument();
    expect(screen.getByTestId("change-records-grid")).toBeInTheDocument();
  });
});

import type { ComponentProps } from "react";

import { render, screen } from "@testing-library/react";

import type { useActivityDetailsApi } from "~activities/api";
import type { ActivityLogDetailRead } from "~api/ffc-api-model";
import type { PageShell } from "~shared/components/page-shell";
import { makeActivity } from "~test-utils";
import { mockEntityStatusChip, mockStatus } from "~test-utils/mocks/entityStatusChip";

import { ActivityDetailsHeader } from "./ActivityDetailsHeader";

type MockPageShellHeaderProps = ComponentProps<typeof PageShell.Header>;
type UseActivityDetailsApiResult = ReturnType<typeof useActivityDetailsApi>;

const mockUseActivityDetailsApi = jest.fn() as jest.MockedFunction<typeof useActivityDetailsApi>;
const mockPageShellHeader = jest.fn() as jest.MockedFunction<
  (props: MockPageShellHeaderProps) => void
>;

jest.mock("~activities/api", () => ({
  useActivityDetailsApi: (id: string | undefined) => mockUseActivityDetailsApi(id),
}));

jest.mock("~shared/components/page-shell", () => ({
  PageShell: {
    Header: (props: MockPageShellHeaderProps) => {
      mockPageShellHeader(props);
      return <div data-testid="page-shell-header">{"title" in props ? props.title : null}</div>;
    },
  },
}));

jest.mock("~shared/components/entity-status-chip", () => mockEntityStatusChip);

function primeEntity(entity: Partial<ActivityLogDetailRead> | undefined) {
  mockUseActivityDetailsApi.mockReturnValue({
    data: entity,
  } as unknown as UseActivityDetailsApiResult);
}

function renderHeader() {
  render(<ActivityDetailsHeader activityId="act-1" backUrl="/activities" />);
}

function lastHeaderProps() {
  return mockPageShellHeader.mock.lastCall![0];
}

describe("ActivityDetailsHeader", () => {
  it("queries activity details for the supplied activityId", () => {
    primeEntity(undefined);

    renderHeader();

    expect(mockUseActivityDetailsApi).toHaveBeenCalledWith("act-1");
    expect(lastHeaderProps().backUrl).toBe("/activities");
  });

  it("renders the activity id and its status chip in the title when loaded", () => {
    primeEntity(makeActivity({ id: "act-1", status: "in_progress" }));

    renderHeader();

    expect(screen.getByText("act-1")).toBeInTheDocument();
    expect(mockStatus).toHaveBeenCalledWith({ status: "in_progress" });
  });

  it("does not render a status chip while the activity is loading", () => {
    primeEntity(undefined);

    renderHeader();

    expect(screen.queryByTestId("status")).not.toBeInTheDocument();
  });

  it("shows the activity action as the subtitle when loaded", () => {
    primeEntity(makeActivity({ action: "delete_entitlement" }));

    renderHeader();

    expect(lastHeaderProps().subtitle).toBe("Activity: delete_entitlement");
  });

  it("falls back to a generic subtitle and avatar while the activity is loading", () => {
    primeEntity(undefined);

    renderHeader();

    expect(lastHeaderProps().subtitle).toBe("Activity details");
    expect(lastHeaderProps().avatar).toMatchObject({ text: "?", jdenticonValue: "" });
  });

  it("uses the activity id for the avatar when loaded", () => {
    primeEntity(makeActivity({ id: "act-1" }));

    renderHeader();

    expect(lastHeaderProps().avatar).toMatchObject({ text: "act-1", jdenticonValue: "act-1" });
  });

  it("uses the action as the avatar jdenticon when the activity has no id", () => {
    primeEntity({ action: "create_organization" });

    renderHeader();

    expect(lastHeaderProps().avatar).toMatchObject({ jdenticonValue: "create_organization" });
  });
});

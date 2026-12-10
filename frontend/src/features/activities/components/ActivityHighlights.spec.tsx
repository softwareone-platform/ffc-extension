import { render, screen } from "@testing-library/react";

import type { ActivityLogDetailRead } from "~api/ffc-api-model";
import { highlightValues, makeActivity } from "~test-utils";

import { NO_VALUE } from "./ActivityHighlights.spec.mocks";

import { ActivityHighlights } from "./ActivityHighlights";

function renderHighlights(activity: ActivityLogDetailRead) {
  return render(<ActivityHighlights activity={activity} />);
}

describe("ActivityHighlights", () => {
  it("renders a skeleton while the activity has no id", () => {
    renderHighlights({ ...makeActivity(), id: "" });

    expect(screen.getByTestId("skeleton")).toBeInTheDocument();
    expect(screen.queryByTestId("highlight-item")).not.toBeInTheDocument();
  });

  it("renders the actor, recorded-at time, action, change count and message in order", () => {
    renderHighlights(
      makeActivity({
        action: "create_organization",
        message: "Organization created",
        events: { recorded: { at: "2026-01-15T10:00:00Z", by: null } },
      }),
    );

    expect(Object.entries(highlightValues())).toEqual([
      ["", NO_VALUE],
      ["recorded_at", "date(2026-01-15T10:00:00Z) time(2026-01-15T10:00:00Z)"],
      ["actionId", "create_organization"],
      ["changeRecordsNumber", "1"],
      ["message", "Organization created"],
    ]);
  });

  it("renders the recording actor with a jdenticon avatar from its id", () => {
    renderHighlights(
      makeActivity({
        events: {
          recorded: {
            at: "2026-01-15T10:00:00Z",
            by: { id: "usr-1", type: "user", name: "Jane Doe" },
          },
        },
      }),
    );

    expect(screen.getByTestId("primary")).toHaveTextContent("Jane Doe");
    expect(screen.getByTestId("secondary")).toHaveTextContent("usr-1");
    expect(screen.getByTestId("avatar")).toHaveAttribute("data-jdenticon-value", "usr-1");
  });

  it("falls back to NO_VALUE as actor secondary content when the actor has no id", () => {
    renderHighlights(
      makeActivity({
        events: {
          recorded: { at: "2026-01-15T10:00:00Z", by: { id: "", type: "system", name: "Cron" } },
        },
      }),
    );

    expect(screen.getByTestId("secondary")).toHaveTextContent(NO_VALUE);
  });

  it("shows zero change records when the activity has no changes", () => {
    renderHighlights(makeActivity({ changes: undefined }));

    expect(highlightValues().changeRecordsNumber).toBe("0");
  });
});

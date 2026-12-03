import { render, screen } from "@testing-library/react";

import { mockDesignSystemCard } from "~test-utils/mocks/designSystemCard";

import { Panel } from "./Panel";

jest.mock("@swo/design-system/card", () => mockDesignSystemCard);

describe("Panel", () => {
  it("titles its content", () => {
    render(<Panel title={"Datasource Coverage"}>content</Panel>);

    expect(screen.getByRole("heading", { name: "Datasource Coverage" })).toBeInTheDocument();
    expect(screen.getByText("content")).toBeInTheDocument();
  });

  it("shows its action", () => {
    render(
      <Panel title={"Datasource Coverage"} action={<button type="button">Show all</button>}>
        content
      </Panel>,
    );

    expect(screen.getByRole("button", { name: "Show all" })).toBeInTheDocument();
  });

  it("takes the class that sets its width in the panel grid", () => {
    render(
      <Panel title={"Datasource Coverage"} className={"ffc-panel--full"}>
        content
      </Panel>,
    );

    expect(screen.getByTestId("card")).toHaveClass("ffc-panel", "ffc-panel--full");
  });
});

import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";

import { mockDesignSystemCard } from "~test-utils/mocks/designSystemCard";

import { KpiTile, KpiTileProps } from "./KpiTile";

jest.mock("@swo/design-system/card", () => mockDesignSystemCard);
// The real icon sets state after it mounts, outside the render the spec waits for.
jest.mock("@swo/design-system/icon", () => ({ Icon: () => null }));

function renderTile(props: Partial<KpiTileProps> = {}) {
  render(
    <MemoryRouter>
      <KpiTile label={"Active"} value={"96"} {...props} />
    </MemoryRouter>,
  );
}

describe("KpiTile", () => {
  it("shows the label and the value without a link", () => {
    renderTile();

    expect(screen.getByText("Active")).toBeInTheDocument();
    expect(screen.getByText("96")).toBeInTheDocument();
    expect(screen.queryByRole("link")).not.toBeInTheDocument();
  });

  it("links the whole tile to its target", () => {
    renderTile({ linkTo: "/organizations?status=active" });

    const link = screen.getByRole("link");
    expect(link).toHaveAttribute("href", "/organizations?status=active");
    expect(link).toHaveTextContent("96");
  });

  it("shows the tag after the label", () => {
    renderTile({ tag: "mock" });

    expect(screen.getByText("Active")).toHaveTextContent("Active mock");
  });

  it("marks the label with a swatch of the colour and leaves the value alone", () => {
    renderTile({ color: "rgb(63, 166, 80)" });

    expect(screen.getByTestId("kpi-swatch")).toHaveStyle({
      background: "rgb(63, 166, 80)",
    });
    expect(screen.getByText("96")).not.toHaveAttribute("style");
  });

  it("shows the caption under the value", () => {
    renderTile({ caption: "Coverage" });

    expect(screen.getByText("Coverage")).toBeInTheDocument();
  });

  it.each(["up", "down"] as const)("marks a tile whose figure goes %s", (trend) => {
    renderTile({ trend });

    expect(screen.getByTestId("card")).toHaveClass(`ffc-kpi--${trend}`);
  });
});

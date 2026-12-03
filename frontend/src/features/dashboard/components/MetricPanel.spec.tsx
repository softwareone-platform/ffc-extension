import { render, screen } from "@testing-library/react";

import { mockDesignSystemCard } from "~test-utils/mocks/designSystemCard";
import { mockKpiTileModule } from "~test-utils/mocks/kpiTile";

import { MetricPanel } from "./MetricPanel";

jest.mock("@swo/design-system/card", () => mockDesignSystemCard);
jest.mock("~shared/components/panel/KpiTile", () => mockKpiTileModule);

describe("MetricPanel", () => {
  it("describes the panel under its title", () => {
    render(<MetricPanel title={"Adoption Funnel"} description={"Monthly trend"} />);

    expect(screen.getByRole("heading", { name: "Adoption Funnel" })).toBeInTheDocument();
    expect(screen.getByText("Monthly trend")).toBeInTheDocument();
  });

  it("shows a tile per figure", () => {
    render(
      <MetricPanel
        title={"Trial vs Paid"}
        kpis={[
          { label: "Paid", value: "78" },
          { label: "Trial", value: "42" },
        ]}
      />,
    );

    expect(screen.getAllByTestId("kpi-tile").map((tile) => tile.textContent)).toEqual([
      "Paid",
      "Trial",
    ]);
  });

  it("labels the aside beside the trend", () => {
    render(
      <MetricPanel
        title={"Trial vs Paid"}
        trend={<span>trend</span>}
        aside={<span>donut</span>}
        asideLabel={"Current distribution"}
      />,
    );

    expect(screen.getByText("trend")).toBeInTheDocument();
    expect(screen.getByText("donut")).toBeInTheDocument();
    expect(screen.getByText("Current distribution")).toBeInTheDocument();
  });

  it("shows the trend alone, without an aside label, when there is no aside", () => {
    render(
      <MetricPanel
        title={"Organizations by Status"}
        trend={<span>trend</span>}
        asideLabel={"Current distribution"}
      />,
    );

    expect(screen.getByText("trend")).toBeInTheDocument();
    expect(screen.queryByText("Current distribution")).not.toBeInTheDocument();
  });

  it("shows whatever else the panel holds under the trend", () => {
    render(<MetricPanel title={"Adoption Funnel"}>legend</MetricPanel>);

    expect(screen.getByText("legend")).toBeInTheDocument();
  });
});

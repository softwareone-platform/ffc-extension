import type { ComponentProps } from "react";

import { render, screen } from "@testing-library/react";

import type { Chip } from "@swo/design-system/chip";
import type { GridColumnDefinition } from "@swo/design-system/grid";

import { renderColumnCell } from "~test-utils";
import { mockDesignSystemGrid, mockUseGridInMemory } from "~test-utils/mocks/designSystemGrid";
import { mockGridCellDate } from "~test-utils/mocks/gridCellDate";

import { MaturityRow } from "../api/model";
import { MaturityGrid } from "./MaturityGrid";

jest.mock("@swo/design-system/grid", () => mockDesignSystemGrid);
jest.mock("@swo/design-system/chip", () => ({
  Chip: ({ label }: Pick<ComponentProps<typeof Chip>, "label">) => <span>{label}</span>,
}));
jest.mock("~shared/components/grid/GridCellDate", () => mockGridCellDate);

const ROW: MaturityRow = {
  id: "FORG-1",
  organizationName: "Northwind Traders",
  level: 3,
  dataSources: 2,
  hasConsumption: true,
  hasUsage: true,
  hasRecommendations: false,
  lastActivity: "2026-11-20T10:00:00Z",
};

function gridColumns() {
  render(<MaturityGrid rows={[ROW]} />);
  const [, config] = mockUseGridInMemory.mock.lastCall!;
  return config.columns as GridColumnDefinition<MaturityRow>[];
}

describe("MaturityGrid", () => {
  it("lists the rows with the most mature organizations first", () => {
    render(<MaturityGrid rows={[ROW]} />);

    const [rows, config] = mockUseGridInMemory.mock.lastCall!;
    expect(rows).toEqual([ROW]);
    expect(config.sort).toEqual([{ field: "level", direction: "desc" }]);
  });

  it("names the organization's maturity level", () => {
    renderColumnCell(gridColumns(), "level", ROW);

    expect(screen.getByText("optimizing")).toBeInTheDocument();
  });

  it.each([
    ["hasConsumption", "yes"],
    ["hasUsage", "yes"],
    ["hasRecommendations", "no"],
  ])("answers %s with %s", (column, answer) => {
    renderColumnCell(gridColumns(), column, ROW);

    expect(screen.getByText(answer)).toBeInTheDocument();
  });

  it("shows the datasource count and the last activity", () => {
    const columns = gridColumns();

    renderColumnCell(columns, "dataSources", ROW);
    renderColumnCell(columns, "lastActivity", ROW);

    expect(screen.getByText("2")).toBeInTheDocument();
    expect(screen.getByTestId("grid-cell-date")).toHaveTextContent(ROW.lastActivity);
  });
});

import type { ComponentProps } from "react";

import { render, screen } from "@testing-library/react";

import type { Chip } from "@swo/design-system/chip";
import type { GridColumnDefinition } from "@swo/design-system/grid";

import { renderColumnCell } from "~test-utils";
import { mockDesignSystemGrid, mockUseGridInMemory } from "~test-utils/mocks/designSystemGrid";

import { ORGANISATION_STATUSES, TopSpendOrganization } from "../api/model";
import { TopSpendGrid } from "./TopSpendGrid";

type ChipProps = Pick<ComponentProps<typeof Chip>, "label" | "color">;

jest.mock("@swo/design-system/grid", () => mockDesignSystemGrid);
jest.mock("@swo/design-system/chip", () => ({
  Chip: ({ label, color }: ChipProps) => <span data-color={color}>{label}</span>,
}));

const ROW: TopSpendOrganization = {
  id: "FORG-1",
  organizationName: "Northwind Traders",
  status: "active",
  monthlySpend: 1234567,
};

function gridConfig() {
  render(<TopSpendGrid rows={[ROW]} />);
  const [, config] = mockUseGridInMemory.mock.lastCall!;
  return config;
}

const gridColumns = () => gridConfig().columns as GridColumnDefinition<TopSpendOrganization>[];

describe("TopSpendGrid", () => {
  it("lists the rows with the highest spend first", () => {
    render(<TopSpendGrid rows={[ROW]} />);

    const [rows, config] = mockUseGridInMemory.mock.lastCall!;
    expect(rows).toEqual([ROW]);
    expect(config.sort).toEqual([{ field: "monthlySpend", direction: "desc" }]);
  });

  it("hides the toolbar and the footer, as there is nothing to page through", () => {
    expect(gridConfig()).toMatchObject({ isToHideToolbar: true, isToHideFooter: true });
  });

  it("pages by five, so the grid adds no empty rows under a short list", () => {
    expect(gridConfig()).toMatchObject({ paging: { pageSize: 5 } });
  });

  it("keeps the same paging across renders, so the grid does not reset itself in a loop", () => {
    const { rerender } = render(<TopSpendGrid rows={[ROW]} />);
    const [, first] = mockUseGridInMemory.mock.lastCall!;

    rerender(<TopSpendGrid rows={[ROW]} />);

    const [, second] = mockUseGridInMemory.mock.lastCall!;
    expect(second.paging).toBe(first.paging);
  });

  it.each([
    ["active", "success"],
    ["terminated", "gray"],
    ["deleted", "danger"],
  ] as const)("shows the %s status as a %s chip", (status, color) => {
    renderColumnCell(gridColumns(), "status", { ...ROW, status });

    expect(screen.getByText(status)).toHaveAttribute("data-color", color);
  });

  it("shows the spend in dollars with thousands separators", () => {
    renderColumnCell(gridColumns(), "monthlySpend", ROW);

    expect(screen.getByText("$1,234,567")).toBeInTheDocument();
  });

  it("names the organization", () => {
    renderColumnCell(gridColumns(), "organizationName", ROW);

    expect(screen.getByText(ROW.organizationName)).toBeInTheDocument();
  });

  it("offers every organization status as a filter option", () => {
    const status = gridConfig().fields?.find((field) => field.name === "status");

    expect(status).toMatchObject({
      type: "list",
      options: ORGANISATION_STATUSES.map((value) => ({ value, label: value })),
    });
  });
});

import { render } from "@testing-library/react";
import { format, subDays } from "date-fns";

import { mockDesignSystemGrid, mockUseGridInMemory } from "~test-utils/mocks/designSystemGrid";
import { mockFormatDateModule } from "~test-utils/mocks/formatDate";
import {
  mockGridInfoDialogConfigurationModule,
  mockUseGridInfoDialogConfiguration,
} from "~test-utils/mocks/gridHooks";

import { OrganizationWithoutDatasources } from "../api/model";
import { NoDatasourcesGrid } from "./NoDatasourcesGrid";

jest.mock("@swo/design-system/grid", () => mockDesignSystemGrid);
jest.mock("@swo/design-system/chip", () => ({ Chip: () => null }));
jest.mock("~shared/hooks/useFormatDate", () => mockFormatDateModule);
jest.mock(
  "~shared/hooks/useGridInfoDialogConfiguration",
  () => mockGridInfoDialogConfigurationModule,
);

// Twelve organizations created on consecutive days, the newest first.
const ROWS: OrganizationWithoutDatasources[] = Array.from({ length: 12 }, (_, index) => ({
  id: `org-${index}`,
  organizationName: `Organization ${index}`,
  createdAt: `2026-01-${String(12 - index).padStart(2, "0")}`,
  billingStatus: "paid",
}));

const TODAY = new Date(2026, 11, 3, 12);

describe("NoDatasourcesGrid", () => {
  beforeEach(() => {
    mockUseGridInfoDialogConfiguration.mockReturnValue({
      noDataConfiguration: {
        title: "No results found",
        description: "There is no data available to display.",
        button: undefined,
      },
    });
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  it("lists only the five organizations longest without a datasource, oldest first", () => {
    render(<NoDatasourcesGrid rows={ROWS} />);

    const [rows] = mockUseGridInMemory.mock.lastCall!;
    expect(rows.map((row) => (row as OrganizationWithoutDatasources).id)).toEqual([
      "org-11",
      "org-10",
      "org-9",
      "org-8",
      "org-7",
    ]);
  });

  it.each([
    [21, "high"],
    [20, "medium"],
    [7, "medium"],
    [6, "low"],
  ])("rates %i days without a datasource as %s priority", (days, priority) => {
    jest.useFakeTimers().setSystemTime(TODAY);
    const createdAt = format(subDays(TODAY, days), "yyyy-MM-dd");

    render(<NoDatasourcesGrid rows={[{ ...ROWS[0], createdAt }]} />);

    const [rows] = mockUseGridInMemory.mock.lastCall!;
    expect(rows).toEqual([expect.objectContaining({ daysSinceCreation: days, priority })]);
  });

  it("hides the toolbar and the footer, as there is nothing to page through", () => {
    render(<NoDatasourcesGrid rows={ROWS} />);

    const [, config] = mockUseGridInMemory.mock.lastCall!;
    expect(config).toMatchObject({ isToHideToolbar: true, isToHideFooter: true });
  });

  it("pages by five, so the grid adds no empty rows under a short list", () => {
    render(<NoDatasourcesGrid rows={ROWS} />);

    const [, config] = mockUseGridInMemory.mock.lastCall!;
    expect(config).toMatchObject({ paging: { pageSize: 5 } });
  });

  it("keeps the same paging across renders, so the grid does not reset itself in a loop", () => {
    const { rerender } = render(<NoDatasourcesGrid rows={ROWS} />);
    const [, first] = mockUseGridInMemory.mock.lastCall!;

    rerender(<NoDatasourcesGrid rows={ROWS} />);

    const [, second] = mockUseGridInMemory.mock.lastCall!;
    expect(second.paging).toBe(first.paging);
  });

  it("shows only the title when the list is empty, with no description and no button", () => {
    render(<NoDatasourcesGrid rows={[]} />);

    const [, config] = mockUseGridInMemory.mock.lastCall!;
    expect(config.noDataConfiguration).toEqual({
      title: "No results found",
      description: undefined,
      button: undefined,
    });
  });
});

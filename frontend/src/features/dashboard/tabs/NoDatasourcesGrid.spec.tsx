import { render } from "@testing-library/react";

import { mockDesignSystemGrid, mockUseGridInMemory } from "~test-utils/mocks/designSystemGrid";

import { OrganizationWithoutDatasources } from "../api/model";
import { NoDatasourcesGrid } from "./NoDatasourcesGrid";

jest.mock("@swo/design-system/grid", () => mockDesignSystemGrid);
jest.mock("@swo/design-system/chip", () => ({ Chip: () => null }));
jest.mock("@swo/design-system/utils", () => ({ useFormatDate: () => (date: string) => date }));

// Twelve organizations created on consecutive days, the newest first.
const ROWS: OrganizationWithoutDatasources[] = Array.from({ length: 12 }, (_, index) => ({
  id: `org-${index}`,
  organizationName: `Organization ${index}`,
  createdAt: `2026-01-${String(12 - index).padStart(2, "0")}`,
  billingStatus: "paid",
}));

describe("NoDatasourcesGrid", () => {
  it("lists only the ten organizations longest without a datasource, oldest first", () => {
    render(<NoDatasourcesGrid rows={ROWS} />);

    const [rows] = mockUseGridInMemory.mock.lastCall!;
    expect(rows.map((row) => (row as OrganizationWithoutDatasources).id)).toEqual([
      "org-11",
      "org-10",
      "org-9",
      "org-8",
      "org-7",
      "org-6",
      "org-5",
      "org-4",
      "org-3",
      "org-2",
    ]);
  });

  it("hides the toolbar and the footer, as there is nothing to page through", () => {
    render(<NoDatasourcesGrid rows={ROWS} />);

    const [, config] = mockUseGridInMemory.mock.lastCall!;
    expect(config).toMatchObject({ isToHideToolbar: true, isToHideFooter: true });
  });
});

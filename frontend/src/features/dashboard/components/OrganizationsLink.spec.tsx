import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, useLocation } from "react-router-dom";

import { mockDesignSystemButton } from "~test-utils/mocks/designSystemButton";

import { DashboardFilters, DashboardFiltersContext } from "./DashboardFiltersContext";
import { defaultDateRange } from "./dateRanges";
import { OrganizationsLink } from "./OrganizationsLink";

jest.mock("@swo/design-system/button", () => mockDesignSystemButton);

function LocationProbe() {
  const { pathname, search } = useLocation();
  return <output data-testid="location">{`${pathname}${search}`}</output>;
}

function renderLink(picks: Partial<DashboardFilters> = {}) {
  const filters: DashboardFilters = {
    ...defaultDateRange(),
    statuses: [],
    billingStatuses: [],
    providers: [],
    ...picks,
  };
  return render(
    <MemoryRouter initialEntries={["/dashboard/adoption"]}>
      <DashboardFiltersContext.Provider
        value={{ filters, setFilters: jest.fn(), resetFilters: jest.fn() }}
      >
        <OrganizationsLink />
        <LocationProbe />
      </DashboardFiltersContext.Provider>
    </MemoryRouter>,
  );
}

function currentUrl() {
  return new URL(screen.getByTestId("location").textContent ?? "", "https://example.test");
}

describe("OrganizationsLink", () => {
  it("opens the Organizations list on a grid view carrying every sidebar pick", async () => {
    renderLink({ statuses: ["active"], billingStatuses: ["paid"], providers: ["azure"] });

    await userEvent.click(screen.getByRole("button", { name: "open" }));

    const url = currentUrl();
    const view = JSON.parse(url.searchParams.get("view") ?? "null");
    expect(url.pathname).toBe("/organizations");
    expect(view.configuration.filters.value[0].value).toEqual([
      { operator: "eq", field: "status", value: "active" },
      { operator: "eq", field: "billing_status", value: "paid" },
      { operator: "eq", field: "cloud_provider", value: "azure" },
    ]);
  });

  it("opens the plain Organizations list when nothing is picked", async () => {
    renderLink();

    await userEvent.click(screen.getByRole("button", { name: "open" }));

    const url = currentUrl();
    expect(url.pathname).toBe("/organizations");
    expect(url.search).toBe("");
  });
});

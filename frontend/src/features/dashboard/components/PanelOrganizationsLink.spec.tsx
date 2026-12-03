import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, useLocation } from "react-router-dom";

import { mockDesignSystemButton } from "~test-utils/mocks/designSystemButton";

import { DashboardFilters, DashboardFiltersContext } from "./DashboardFiltersContext";
import { PanelOrganizationsLink, PanelOrganizationsLinkProps } from "./PanelOrganizationsLink";

jest.mock("@swo/design-system/button", () => mockDesignSystemButton);

function LocationProbe() {
  const { pathname, search } = useLocation();
  return <output data-testid="location">{`${pathname}${search}`}</output>;
}

function renderLink(
  picks: Partial<DashboardFilters>,
  narrowTo?: PanelOrganizationsLinkProps["narrowTo"],
) {
  const filters: DashboardFilters = {
    dates: {},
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
        <PanelOrganizationsLink label={"Show all"} viewTitle={"Panel view"} narrowTo={narrowTo} />
        <LocationProbe />
      </DashboardFiltersContext.Provider>
    </MemoryRouter>,
  );
}

function linkedView() {
  const url = new URL(screen.getByTestId("location").textContent ?? "", "https://example.test");
  return { pathname: url.pathname, view: JSON.parse(url.searchParams.get("view") ?? "null") };
}

describe("PanelOrganizationsLink", () => {
  it("opens the Organizations list on a titled grid view carrying the sidebar picks", async () => {
    renderLink({ billingStatuses: ["paid"], providers: ["azure"] });

    await userEvent.click(screen.getByRole("button", { name: "Show all" }));

    const { pathname, view } = linkedView();
    expect(pathname).toBe("/organizations");
    expect(view.title).toBe("Panel view");
    expect(view.configuration.filters.value[0].value).toEqual([
      { operator: "neq", field: "status", value: "deleted" },
      { operator: "eq", field: "billing_status", value: "paid" },
      { operator: "eq", field: "cloud_provider", value: "azure" },
    ]);
  });

  it("replaces a sidebar pick with the panel's own filter and keeps the other picks", async () => {
    renderLink(
      { statuses: ["terminated"], billingStatuses: ["trial"] },
      { statuses: ["active"], withoutDatasources: true },
    );

    await userEvent.click(screen.getByRole("button", { name: "Show all" }));

    expect(linkedView().view.configuration.filters.value[0].value).toEqual([
      { operator: "eq", field: "status", value: "active" },
      { operator: "eq", field: "billing_status", value: "trial" },
      { operator: "eq", field: "datasources", value: "none" },
    ]);
  });
});

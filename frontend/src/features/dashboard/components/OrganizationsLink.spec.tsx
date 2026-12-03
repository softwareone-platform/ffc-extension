import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, useLocation } from "react-router-dom";

import { mockDesignSystemButton } from "~test-utils/mocks/designSystemButton";
import { mockFormatDateModule } from "~test-utils/mocks/formatDate";

import { DashboardFilters, DashboardFiltersContext } from "./DashboardFiltersContext";
import { OrganizationsLink } from "./OrganizationsLink";

jest.mock("@swo/design-system/button", () => mockDesignSystemButton);
jest.mock("~shared/hooks/useFormatDate", () => mockFormatDateModule);

function LocationProbe() {
  const { pathname, search } = useLocation();
  return <output data-testid="location">{`${pathname}${search}`}</output>;
}

const YEAR = { from: new Date(2026, 0, 1), to: new Date(2026, 11, 31) };
const JUNE = { from: new Date(2026, 5, 1), to: new Date(2026, 5, 30) };

function renderLink(picks: Partial<DashboardFilters> = {}) {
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

  it("counts the picked options beside the button, each ticked date field once", () => {
    renderLink({
      dates: { created: YEAR, updated: YEAR },
      statuses: ["active", "terminated"],
      providers: ["azure"],
    });

    expect(screen.getByRole("button", { name: "details" })).toHaveTextContent("5");
  });

  it("leaves a ticked date field out of the count until it has a range", () => {
    renderLink({ dates: { created: null }, statuses: ["active"] });

    expect(screen.getByRole("button", { name: "details" })).toHaveTextContent("1");
  });

  it("shows no counter when nothing is picked", () => {
    renderLink();

    expect(screen.queryByRole("button", { name: "details" })).not.toBeInTheDocument();
  });

  it("lists each picked filter with its values once the details button is clicked", async () => {
    renderLink({
      dates: { created: YEAR, updated: JUNE },
      billingStatuses: ["paid", "trial"],
    });

    await userEvent.click(screen.getByRole("button", { name: "details" }));

    const items = screen
      .getAllByRole("term")
      .map((term) => [term.textContent, term.nextElementSibling?.textContent]);
    expect(items).toEqual([
      ["created", `date(${YEAR.from}) - date(${YEAR.to})`],
      ["updated", `date(${JUNE.from}) - date(${JUNE.to})`],
      ["billingStatus mockTag", "paid, trial"],
    ]);
  });
});

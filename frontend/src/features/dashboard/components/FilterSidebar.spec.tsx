import type { ComponentProps } from "react";

import { act, fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, useLocation } from "react-router-dom";

import type { Checkbox } from "@swo/design-system/checkbox";

import { mockFormatDateModule } from "~test-utils/mocks/formatDate";

import { DashboardFiltersProvider } from "./DashboardFiltersProvider";
import type { DateRangePicker } from "./DateRangePicker";
import { FilterSidebar } from "./FilterSidebar";

type PickerProps = ComponentProps<typeof DateRangePicker>;
type CheckboxProps = Pick<ComponentProps<typeof Checkbox>, "label" | "isChecked" | "onChange">;

const mockDateRangePicker = jest.fn() as jest.MockedFunction<(props: PickerProps) => void>;

jest.mock("./DateRangePicker", () => ({
  DateRangePicker: (props: PickerProps) => {
    mockDateRangePicker(props);
    return <button type="button">{props.title}</button>;
  },
}));
jest.mock("./OrganizationsLink", () => ({
  OrganizationsLink: () => <button type="button">open organizations</button>,
}));
jest.mock("~shared/hooks/useFormatDate", () => mockFormatDateModule);
// The real icon sets state after it mounts, outside the render the spec waits for; the real
// checkbox draws its tick with that icon through an import this mock cannot reach.
jest.mock("@swo/design-system/icon", () => ({ Icon: () => null }));
jest.mock("@swo/design-system/checkbox", () => ({
  Checkbox: ({ label, isChecked, onChange }: CheckboxProps) => (
    <label>
      <input type="checkbox" checked={isChecked} onChange={onChange} />
      {label}
    </label>
  ),
}));

function LocationProbe() {
  return <output data-testid="query">{decodeURIComponent(useLocation().search)}</output>;
}

function renderCollapsedSidebar(query = "", tab = "adoption") {
  render(
    <MemoryRouter initialEntries={[`/${tab}${query}`]}>
      <DashboardFiltersProvider>
        <FilterSidebar />
        <LocationProbe />
      </DashboardFiltersProvider>
    </MemoryRouter>,
  );
}

/** The sidebar opens collapsed; every spec about a filter expands it first. */
function renderSidebar(query = "", tab = "adoption") {
  renderCollapsedSidebar(query, tab);
  fireEvent.click(screen.getByRole("button", { name: "expand" }));
}

const query = () => screen.getByTestId("query");

describe("FilterSidebar", () => {
  it("opens with no date field ticked and nothing to reset", () => {
    renderSidebar();

    expect(screen.getByRole("checkbox", { name: "created" })).not.toBeChecked();
    expect(screen.getByRole("checkbox", { name: "updated" })).not.toBeChecked();
    expect(screen.getByRole("button", { name: "reset" })).toBeDisabled();
  });

  it("ticks a date field without a range and offers its picker", async () => {
    renderSidebar();

    await userEvent.click(screen.getByRole("checkbox", { name: "created" }));

    expect(query()).toHaveTextContent("?dateFields=created");
    expect(screen.getByText("noRange")).toBeInTheDocument();
    expect(mockDateRangePicker).toHaveBeenLastCalledWith(expect.objectContaining({ value: null }));
  });

  it("offers no picker for a field that isn't ticked", () => {
    renderSidebar("?dateFields=created");

    expect(mockDateRangePicker).toHaveBeenCalledTimes(1);
  });

  it("shows the applied range under its field, in the grids' date format", () => {
    renderSidebar("?dateFields=updated&updatedFrom=2026-06-01&updatedTo=2026-06-30");

    expect(
      screen.getByText(`date(${new Date(2026, 5, 1)}) - date(${new Date(2026, 5, 30)})`),
    ).toBeInTheDocument();
  });

  it("keeps the range the picker applies for that field only", () => {
    renderSidebar("?dateFields=created,updated");
    const updated = mockDateRangePicker.mock.calls[1][0];

    act(() => updated.onChange({ from: new Date(2026, 5, 1), to: new Date(2026, 5, 30) }));

    expect(query()).toHaveTextContent(
      "?dateFields=created,updated&updatedFrom=2026-06-01&updatedTo=2026-06-30",
    );
  });

  it("drops a field's range when the field is unticked", async () => {
    renderSidebar("?dateFields=created&createdFrom=2026-06-01&createdTo=2026-06-30");

    await userEvent.click(screen.getByRole("checkbox", { name: "created" }));

    expect(query()).toBeEmptyDOMElement();
  });

  it("keeps picked statuses in their listed order whatever the click order", async () => {
    renderSidebar();

    await userEvent.click(screen.getByRole("checkbox", { name: "terminated" }));
    await userEvent.click(screen.getByRole("checkbox", { name: "active" }));

    expect(query()).toHaveTextContent("?statuses=active,terminated");
  });

  it("clears every pick on Reset", async () => {
    renderSidebar("?statuses=active&providers=aws&dateFields=created");

    await userEvent.click(screen.getByRole("button", { name: "reset" }));

    expect(query()).toBeEmptyDOMElement();
  });

  it("links to Organizations from a tab that counts organizations", () => {
    renderSidebar();

    expect(screen.getByRole("button", { name: "open organizations" })).toBeInTheDocument();
  });

  it("offers the Users & Access tab its own items in place of the organization dates and link", () => {
    renderSidebar("", "users");

    expect(screen.getByRole("checkbox", { name: "lastLogin" })).not.toBeChecked();
    expect(screen.getByRole("group", { name: "engagement" })).toBeInTheDocument();
    expect(screen.getByRole("group", { name: "userType" })).toBeInTheDocument();
    expect(screen.getByRole("group", { name: "hyperscaler mockTag" })).toBeInTheDocument();
    expect(screen.queryByRole("checkbox", { name: "created" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "open organizations" })).not.toBeInTheDocument();
  });

  it("ticks the last login without a range and offers its picker", async () => {
    renderSidebar("", "users");

    await userEvent.click(screen.getByRole("checkbox", { name: "lastLogin" }));

    expect(query()).toHaveTextContent("?dateFields=lastLogin");
    expect(mockDateRangePicker).toHaveBeenLastCalledWith(expect.objectContaining({ value: null }));
  });

  it("keeps the range the picker applies for the last login", () => {
    renderSidebar("?dateFields=lastLogin", "users");
    const lastLogin = mockDateRangePicker.mock.calls[0][0];

    act(() => lastLogin.onChange({ from: new Date(2026, 5, 1), to: new Date(2026, 5, 30) }));

    expect(query()).toHaveTextContent(
      "?dateFields=lastLogin&lastLoginFrom=2026-06-01&lastLoginTo=2026-06-30",
    );
  });

  it("drops the last login's range when it is unticked", async () => {
    renderSidebar("?dateFields=lastLogin&lastLoginFrom=2026-06-01&lastLoginTo=2026-06-30", "users");

    await userEvent.click(screen.getByRole("checkbox", { name: "lastLogin" }));

    expect(query()).toBeEmptyDOMElement();
  });

  it("writes the engagement and user type picks to the URL", async () => {
    renderSidebar("", "users");

    await userEvent.click(screen.getByRole("checkbox", { name: "idle" }));
    await userEvent.click(screen.getByRole("checkbox", { name: "admin" }));

    expect(query()).toHaveTextContent("?engagements=idle&userTypes=admin");
  });

  it("opens collapsed, with the filters hidden", () => {
    renderCollapsedSidebar();

    expect(screen.queryByRole("checkbox", { name: "created" })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "expand" })).toHaveAttribute(
      "aria-expanded",
      "false",
    );
  });

  it("shows the filters once expanded and hides them again on collapse", async () => {
    renderSidebar();

    expect(screen.getByRole("checkbox", { name: "created" })).toBeInTheDocument();

    await userEvent.click(screen.getByRole("button", { name: "collapse" }));

    expect(screen.queryByRole("checkbox", { name: "created" })).not.toBeInTheDocument();
  });
});

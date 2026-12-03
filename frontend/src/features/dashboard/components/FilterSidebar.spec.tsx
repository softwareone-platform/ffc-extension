import type { ComponentProps } from "react";

import { act, render, screen } from "@testing-library/react";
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
jest.mock("./OrganizationsLink", () => ({ OrganizationsLink: () => null }));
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

function renderSidebar(query = "") {
  render(
    <MemoryRouter initialEntries={[`/dashboard/adoption${query}`]}>
      <DashboardFiltersProvider>
        <FilterSidebar />
        <LocationProbe />
      </DashboardFiltersProvider>
    </MemoryRouter>,
  );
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

  it("hides the filters while collapsed", async () => {
    renderSidebar();

    await userEvent.click(screen.getByRole("button", { name: "collapse" }));

    expect(screen.queryByRole("checkbox", { name: "created" })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "expand" })).toHaveAttribute(
      "aria-expanded",
      "false",
    );
  });
});

import type { ComponentProps } from "react";

import { act, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

import type { DatePickerProps } from "@swo/design-system/date-picker";

import { mockDesignSystemButton } from "~test-utils/mocks/designSystemButton";

import { DateRangePicker } from "./DateRangePicker";

const mockDatePicker = jest.fn() as jest.MockedFunction<(props: DatePickerProps<Date>) => void>;

jest.mock("@swo/design-system/button", () => mockDesignSystemButton);
// The real picker commits a day only through its calendar popup; the spec drives `onChange`.
jest.mock("@swo/design-system/date-picker", () => ({
  DatePicker: (props: DatePickerProps<Date>) => {
    mockDatePicker(props);
    return <output aria-label={props.label}>{props.value?.toDateString()}</output>;
  },
}));

const JUNE = { from: new Date(2026, 5, 1), to: new Date(2026, 5, 30) };

type Props = ComponentProps<typeof DateRangePicker>;

async function openPicker(value: Props["value"]) {
  const onChange: jest.MockedFunction<Props["onChange"]> = jest.fn();
  render(<DateRangePicker title="Created date range" value={value} onChange={onChange} />);
  await userEvent.click(screen.getByRole("button", { name: "Created date range" }));
  return onChange;
}

// Each render calls the mock again, so a picker's current props are its latest call.
function pick(end: "startDate" | "endDate", date: Date) {
  const props = [...mockDatePicker.mock.calls].reverse().find(([{ label }]) => label === end)?.[0];
  act(() => props?.onChange?.(date));
}

describe("DateRangePicker", () => {
  it("keeps Apply disabled until both dates are picked", async () => {
    await openPicker(null);

    pick("startDate", JUNE.from);

    expect(screen.getByRole("button", { name: "apply" })).toBeDisabled();
  });

  it("applies the range once both dates are picked and closes", async () => {
    const onChange = await openPicker(null);
    pick("startDate", JUNE.from);
    pick("endDate", JUNE.to);

    await userEvent.click(screen.getByRole("button", { name: "apply" }));

    expect(onChange).toHaveBeenCalledWith(JUNE);
    expect(screen.queryByRole("button", { name: "apply" })).not.toBeInTheDocument();
  });

  it("caps each date by the other so the start can't pass the end", async () => {
    await openPicker(JUNE);

    const [start, end] = mockDatePicker.mock.calls.slice(-2).map(([props]) => props);

    expect(start.maxDate).toEqual(JUNE.to);
    expect(end.minDate).toEqual(JUNE.from);
  });

  it("has nothing to clear while no range is applied", async () => {
    await openPicker(null);

    expect(screen.getByRole("button", { name: "clearRange" })).toBeDisabled();
  });

  it("clears the applied range and closes", async () => {
    const onChange = await openPicker(JUNE);

    await userEvent.click(screen.getByRole("button", { name: "clearRange" }));

    expect(onChange).toHaveBeenCalledWith(null);
    expect(screen.queryByRole("button", { name: "apply" })).not.toBeInTheDocument();
  });

  it("opens on the applied range again after dates were picked but not applied", async () => {
    await openPicker(JUNE);
    pick("startDate", new Date(2026, 0, 1));
    const trigger = screen.getByRole("button", { name: "Created date range" });
    await userEvent.click(trigger);

    await userEvent.click(trigger);

    expect(screen.getByRole("status", { name: "startDate" })).toHaveTextContent(
      JUNE.from.toDateString(),
    );
  });
});

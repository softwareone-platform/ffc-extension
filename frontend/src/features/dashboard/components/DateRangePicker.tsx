import { ComponentProps, useState } from "react";

import { Button } from "@swo/design-system/button";
import { DatePicker } from "@swo/design-system/date-picker";
import { Icon } from "@swo/design-system/icon";
import { Popover } from "@swo/design-system/popover";

import { useFixedT } from "~shared/hooks/useFixedT";

import { DateRange } from "./dateRanges";

// Module scope: the DS Popover repositions whenever this array changes identity.
const POSITIONS: ComponentProps<typeof Popover>["positions"] = [
  { position: "right-start", offset: { x: 8, y: 0 } },
  { position: "bottom-start" },
  { position: "top-start" },
];

export type DateRangePickerProps = {
  /** Heads the dropdown and names its trigger, which itself shows only an arrow. */
  title: string;
  /** `null` while no range is picked. */
  value: DateRange | null;
  onChange: (next: DateRange | null) => void;
};

/**
 * Date range on SWO primitives — the design system ships no range picker. A dropdown button
 * opens two `DatePicker`s side by side, each capping the other so the start can never pass
 * the end. The dates stay a draft until Apply, which waits for both; Clear drops the range.
 */
export function DateRangePicker({ title, value, onChange }: DateRangePickerProps) {
  const tFilters = useFixedT("dashboard:filters");
  const [isOpen, setIsOpen] = useState(false);
  const [draft, setDraft] = useState<Partial<DateRange>>(value ?? {});

  function toggle(next: boolean) {
    // Each opening starts from the applied range, so dates left unapplied don't come back.
    if (next) {
      setDraft(value ?? {});
    }
    setIsOpen(next);
  }

  function commit(range: DateRange | null) {
    onChange(range);
    setIsOpen(false);
  }

  const { from, to } = draft;

  return (
    <Popover
      trigger={"click-manual"}
      isOpen={isOpen}
      isOpenChange={toggle}
      keepOpenOnOutsideClick={false}
      cssPosition={"fixed"}
      positions={POSITIONS}
      // The DS writes its own background inline, so the surface colour goes through the prop.
      color={"var(--brand-white)"}
      className={"ffc-filter-details ffc-filter-details--wide"}
    >
      <Popover.Target>
        {/* DS `Button` takes no ARIA props, so the disclosure trigger is a native button. */}
        <button
          type={"button"}
          className={"ffc-date-range-picker__trigger"}
          aria-haspopup={"dialog"}
          aria-expanded={isOpen}
          aria-label={title}
        >
          <Icon name={"expand_more"} size={20} />
        </button>
      </Popover.Target>
      <Popover.Content>
        <div className={"ffc-date-range-picker"}>
          <span className={"ffc-date-range-picker__title"}>{title}</span>
          <div className={"ffc-date-range-picker__dates"}>
            <DatePicker<Date>
              label={tFilters("startDate")}
              value={from}
              maxDate={to}
              popoverCssPosition={"fixed"}
              onChange={(next) => setDraft({ ...draft, from: next })}
            />
            <DatePicker<Date>
              label={tFilters("endDate")}
              value={to}
              minDate={from}
              popoverCssPosition={"fixed"}
              onChange={(next) => setDraft({ ...draft, to: next })}
            />
          </div>
          <div className={"ffc-date-range-picker__actions"}>
            <Button type={"text"} onClick={() => commit(null)} isDisabled={!value}>
              {tFilters("clearRange")}
            </Button>
            <Button
              type={"primary"}
              isDisabled={!from || !to}
              onClick={() => from && to && commit({ from, to })}
            >
              {tFilters("apply")}
            </Button>
          </div>
        </div>
      </Popover.Content>
    </Popover>
  );
}

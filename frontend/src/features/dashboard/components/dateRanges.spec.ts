import {
  DEFAULT_PRESET,
  defaultDateRange,
  describeRange,
  formatRange,
  PRESET_KEYS,
  presetRange,
} from "./dateRanges";

describe("dateRanges", () => {
  beforeEach(() => {
    jest.useFakeTimers().setSystemTime(new Date(2026, 11, 3, 15, 30));
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  it.each([
    ["thisMonth", new Date(2026, 11, 1), new Date(2026, 11, 31)],
    ["lastMonth", new Date(2026, 10, 1), new Date(2026, 10, 30)],
    ["thisYear", new Date(2026, 0, 1), new Date(2026, 11, 31)],
    ["lastYear", new Date(2025, 0, 1), new Date(2025, 11, 31)],
  ] as const)("spans whole calendar days for %s", (key, firstDay, lastDay) => {
    const range = presetRange(key);

    expect(range.from).toEqual(firstDay);
    expect(range.to?.toDateString()).toBe(lastDay.toDateString());
  });

  it("defaults to this year at day precision, so a trip through the URL changes nothing", () => {
    expect(defaultDateRange()).toEqual({ from: new Date(2026, 0, 1), to: new Date(2026, 11, 31) });
    expect(describeRange(defaultDateRange())).toBe(DEFAULT_PRESET);
  });

  it.each(PRESET_KEYS)("names the %s range by its preset when only the dates are known", (key) => {
    const { from, to } = presetRange(key);

    const dateOnly = {
      from: new Date(from!.getFullYear(), from!.getMonth(), from!.getDate()),
      to: new Date(to!.getFullYear(), to!.getMonth(), to!.getDate()),
    };

    expect(describeRange(dateOnly)).toBe(key);
  });

  it("names no preset for a range the user picked by hand", () => {
    expect(describeRange({ from: new Date(2026, 2, 5), to: new Date(2026, 3, 9) })).toBeUndefined();
  });

  it("formats a range as two short dates, an ellipsis standing in for a missing end", () => {
    const from = new Date(2026, 0, 1);
    const to = new Date(2026, 11, 31);

    expect(formatRange({ from, to })).toBe("01.01.26 - 31.12.26");
    expect(formatRange({ from })).toBe("01.01.26 - …");
    expect(formatRange({ to })).toBe("… - 31.12.26");
    expect(formatRange({})).toBeUndefined();
  });
});

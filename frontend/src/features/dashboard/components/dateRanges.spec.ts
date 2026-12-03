import { formatRange, rangeMonths } from "./dateRanges";

describe("dateRanges", () => {
  it.each([
    ["a day to the same day a year on", new Date(2025, 11, 3), new Date(2026, 11, 3), 12],
    ["a calendar year", new Date(2026, 0, 1), new Date(2026, 11, 31), 12],
    ["a calendar quarter", new Date(2026, 6, 1), new Date(2026, 8, 30), 3],
    ["one calendar month", new Date(2026, 8, 1), new Date(2026, 8, 30), 1],
    ["a few days", new Date(2026, 8, 10), new Date(2026, 8, 12), 1],
  ])("counts the months of %s with both end days included", (_name, from, to, months) => {
    expect(rangeMonths({ from, to })).toBe(months);
  });

  it("formats a range as two short dates with their days", () => {
    expect(formatRange({ from: new Date(2025, 11, 3), to: new Date(2026, 11, 3) })).toBe(
      "03.12.2025 - 03.12.2026",
    );
  });
});

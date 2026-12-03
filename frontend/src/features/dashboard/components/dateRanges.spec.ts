import { formatRange } from "./dateRanges";

describe("dateRanges", () => {
  it("formats both ends of a range with the given formatter", () => {
    const formatYear = (date: Date) => String(date.getFullYear());

    expect(
      formatRange({ from: new Date(2025, 11, 3), to: new Date(2026, 11, 3) }, formatYear),
    ).toBe("2025 - 2026");
  });
});

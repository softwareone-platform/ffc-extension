import { formatRange } from "./dateRanges";

describe("dateRanges", () => {
  it("formats a range as two short dates with their days", () => {
    expect(formatRange({ from: new Date(2025, 11, 3), to: new Date(2026, 11, 3) })).toBe(
      "03.12.2025 - 03.12.2026",
    );
  });
});

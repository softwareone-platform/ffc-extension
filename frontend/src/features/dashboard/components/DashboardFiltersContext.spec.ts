import {
  DashboardFilters,
  parseDashboardFilters,
  toDashboardSearchParams,
  withDashboardFilters,
} from "./DashboardFiltersContext";

const NOTHING: DashboardFilters = { dates: {}, statuses: [], billingStatuses: [], providers: [] };
const JUNE = { from: new Date(2026, 5, 1), to: new Date(2026, 5, 30) };

function roundTrip(filters: DashboardFilters) {
  return parseDashboardFilters(new URLSearchParams(toDashboardSearchParams(filters).toString()));
}

describe("dashboard filters in the URL", () => {
  it("opens with nothing picked when the URL carries no filters", () => {
    expect(parseDashboardFilters(new URLSearchParams())).toEqual(NOTHING);
  });

  it("writes nothing to the URL when nothing is picked", () => {
    expect(toDashboardSearchParams(NOTHING).toString()).toBe("");
  });

  it("keeps a date field ticked without a range through the URL", () => {
    const filters = { ...NOTHING, dates: { created: null } };

    expect(toDashboardSearchParams(filters).toString()).toBe("dateFields=created");
    expect(roundTrip(filters)).toEqual(filters);
  });

  it("carries each field's own range and every pick through the URL", () => {
    const filters: DashboardFilters = {
      dates: { created: { from: new Date(2026, 2, 5), to: new Date(2026, 3, 9) }, updated: JUNE },
      statuses: ["active", "terminated"],
      billingStatuses: ["paid"],
      providers: ["azure"],
    };

    expect(roundTrip(filters)).toEqual(filters);
  });

  it("drops a date field the URL names but the dashboard doesn't know", () => {
    const filters = parseDashboardFilters(new URLSearchParams("dateFields=deleted,updated"));

    expect(filters.dates).toEqual({ updated: null });
  });

  it("ignores a range for a date field that isn't ticked", () => {
    const filters = parseDashboardFilters(
      new URLSearchParams("createdFrom=2026-06-01&createdTo=2026-06-30"),
    );

    expect(filters.dates).toEqual({});
  });

  it.each([
    ["spells one end wrong", "createdFrom=nope&createdTo=2026-06-30"],
    ["names only one end", "createdTo=2026-06-30"],
    ["puts the start after the end", "createdFrom=2026-06-30&createdTo=2026-06-01"],
  ])("leaves a ticked field without a range when the URL %s", (_name, query) => {
    const filters = parseDashboardFilters(new URLSearchParams(`dateFields=created&${query}`));

    expect(filters.dates).toEqual({ created: null });
  });

  describe("withDashboardFilters", () => {
    it.each(["/organizations", "/entitlements?billing=paid"])(
      "leaves %s as it is when nothing is picked",
      (path) => {
        expect(withDashboardFilters(path, NOTHING)).toBe(path);
      },
    );

    it("appends the picks with the separator the path needs", () => {
      const filters: DashboardFilters = { ...NOTHING, statuses: ["active"] };

      expect(withDashboardFilters("/organizations", filters)).toBe(
        "/organizations?statuses=active",
      );
      expect(withDashboardFilters("/entitlements?billing=paid", filters)).toBe(
        "/entitlements?billing=paid&statuses=active",
      );
    });
  });
});

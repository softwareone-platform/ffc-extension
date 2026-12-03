import { organizationsWithFilters } from "./filteredListLink";

const NONE = {
  dates: {},
  statuses: [],
  billingStatuses: [],
  providers: [],
} as const;

const YEAR = { from: new Date(2026, 0, 1), to: new Date(2026, 11, 31) };

// The year above, as the exclusive "after" / "before" pair the grid filters dates with.
const AFTER = new Date(2025, 11, 31, 23, 59, 59, 999).toISOString();
const BEFORE = new Date(2027, 0, 1).toISOString();
const NOT_DELETED = { operator: "neq", field: "status", value: "deleted" };

function groupsFrom(link: string) {
  const view = JSON.parse(new URL(link, "https://example.test").searchParams.get("view") ?? "null");
  return view.configuration.filters.value;
}

function conditionsFrom(link: string) {
  const view = JSON.parse(new URL(link, "https://example.test").searchParams.get("view") ?? "null");
  return view.configuration.filters.value[0].value;
}

describe("organizationsWithFilters", () => {
  it("links to the plain list when nothing is picked", () => {
    expect(organizationsWithFilters(NONE, "Dashboard filters")).toBe("/organizations");
  });

  it("links to the plain list when the only pick is a date without a range yet", () => {
    const link = organizationsWithFilters(
      { ...NONE, dates: { created: null } },
      "Dashboard filters",
    );

    expect(link).toBe("/organizations");
  });

  it("carries the picks as conditions in a titled grid view, several values as `not` the rest", () => {
    const link = organizationsWithFilters(
      {
        ...NONE,
        statuses: ["active", "terminated"],
        billingStatuses: ["paid"],
        providers: ["azure", "gcp"],
      },
      "Dashboard filters",
    );

    const view = JSON.parse(new URL(link, "https://example.test").searchParams.get("view")!);
    expect(link.startsWith("/organizations?view=")).toBe(true);
    expect(view).toEqual({
      name: "linked",
      title: "Dashboard filters",
      configuration: {
        filters: {
          operator: "or",
          value: [
            {
              operator: "and",
              value: [
                { operator: "neq", field: "status", value: "deleted" },
                { operator: "eq", field: "billing_status", value: "paid" },
                { operator: "neq", field: "cloud_provider", value: "aws" },
              ],
            },
          ],
        },
        sort: [{ field: "events.updated.at", direction: "desc" }],
      },
    });
  });

  it.each(["none", "connected"] as const)(
    "adds the mock datasources condition '%s', on its own enough for a grid view",
    (datasources) => {
      const link = organizationsWithFilters({ ...NONE, datasources }, "Dashboard filters");

      expect(conditionsFrom(link)).toEqual([
        NOT_DELETED,
        { operator: "eq", field: "datasources", value: datasources },
      ]);
    },
  );

  it("keeps deleted organizations out when no status is picked", () => {
    const link = organizationsWithFilters({ ...NONE, providers: ["aws"] }, "Dashboard filters");

    expect(conditionsFrom(link)).toEqual([
      { operator: "neq", field: "status", value: "deleted" },
      { operator: "eq", field: "cloud_provider", value: "aws" },
    ]);
  });

  it("adds no condition for a field whose every value is picked", () => {
    const link = organizationsWithFilters(
      {
        ...NONE,
        statuses: ["active", "terminated", "deleted"],
        billingStatuses: ["paid", "trial"],
        providers: [],
      },
      "Dashboard filters",
    );

    expect(conditionsFrom(link)).toEqual([]);
  });

  it("wraps the inclusive range in the day before and the day after for a ticked date field", () => {
    const link = organizationsWithFilters(
      { ...NONE, dates: { created: YEAR } },
      "Dashboard filters",
    );

    expect(groupsFrom(link)).toEqual([
      {
        operator: "and",
        value: [
          NOT_DELETED,
          { operator: "gt", field: "events.created.at", value: AFTER },
          { operator: "lt", field: "events.created.at", value: BEFORE },
        ],
      },
    ]);
  });

  it("matches created or updated, each in its own range, with one group per date field repeating the picks", () => {
    const june = { from: new Date(2026, 5, 1), to: new Date(2026, 5, 30) };

    const link = organizationsWithFilters(
      { ...NONE, dates: { updated: june, created: YEAR }, providers: ["aws"] },
      "Dashboard filters",
    );

    const provider = { operator: "eq", field: "cloud_provider", value: "aws" };
    expect(groupsFrom(link)).toEqual([
      {
        operator: "and",
        value: [
          NOT_DELETED,
          provider,
          { operator: "gt", field: "events.created.at", value: AFTER },
          { operator: "lt", field: "events.created.at", value: BEFORE },
        ],
      },
      {
        operator: "and",
        value: [
          NOT_DELETED,
          provider,
          {
            operator: "gt",
            field: "events.updated.at",
            value: new Date(2026, 4, 31, 23, 59, 59, 999).toISOString(),
          },
          { operator: "lt", field: "events.updated.at", value: new Date(2026, 6, 1).toISOString() },
        ],
      },
    ]);
  });
});

import { organizationsWithFilters } from "./filteredListLink";

const NONE = { statuses: [], billingStatuses: [], providers: [] } as const;

function conditionsFrom(link: string) {
  const view = JSON.parse(new URL(link, "https://example.test").searchParams.get("view") ?? "null");
  return view.configuration.filters.value[0].value;
}

describe("organizationsWithFilters", () => {
  it("links to the plain list when nothing is picked", () => {
    expect(organizationsWithFilters(NONE, "Dashboard filters")).toBe("/organizations");
  });

  it("carries the picks as conditions in a titled grid view, several values as `not` the rest", () => {
    const link = organizationsWithFilters(
      {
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
        statuses: ["active", "terminated", "deleted"],
        billingStatuses: ["paid", "trial"],
        providers: [],
      },
      "Dashboard filters",
    );

    expect(conditionsFrom(link)).toEqual([]);
  });
});

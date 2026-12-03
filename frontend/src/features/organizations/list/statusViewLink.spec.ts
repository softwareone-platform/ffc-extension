import { organizationsWithStatuses } from "./statusViewLink";

function viewFrom(link: string) {
  const view = new URL(link, "https://example.test").searchParams.get("view");
  return view === null ? null : JSON.parse(view);
}

describe("organizationsWithStatuses", () => {
  it("links to the plain list when no status is picked", () => {
    expect(organizationsWithStatuses([], "Dashboard filters")).toBe("/organizations");
  });

  it("carries the picked statuses as a titled grid view in the `view` param", () => {
    const link = organizationsWithStatuses(["active", "terminated"], "Dashboard filters");

    expect(link.startsWith("/organizations?view=")).toBe(true);
    expect(viewFrom(link)).toEqual({
      name: "linked",
      title: "Dashboard filters",
      configuration: {
        filters: {
          operator: "or",
          value: [
            { operator: "eq", field: "status", value: "active" },
            { operator: "eq", field: "status", value: "terminated" },
          ],
        },
        sort: [{ field: "events.updated.at", direction: "desc" }],
      },
    });
  });
});

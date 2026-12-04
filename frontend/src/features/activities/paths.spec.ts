import { PATHS } from "./paths";

describe("activities paths", () => {
  it("builds the detail URL from an activity id", () => {
    expect(PATHS.detail("act-1")).toBe("/activities/act-1");
  });

  it("exposes the react-router pattern for activity details", () => {
    expect(PATHS.detailMatch).toBe("/activities/:activityId/*");
  });
});

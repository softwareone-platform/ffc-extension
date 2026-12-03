import { render, screen } from "@testing-library/react";

import { ComingSoonPanel } from "./ComingSoonPanel";

describe("ComingSoonPanel", () => {
  it("heads the placeholder with the tab's title", () => {
    render(<ComingSoonPanel title={"Customer Health"} />);

    expect(screen.getByRole("heading", { name: "Customer Health" })).toBeInTheDocument();
    expect(screen.getByText("description")).toBeInTheDocument();
  });
});

import { render, screen, within } from "@testing-library/react";

import { AdoptionFunnel, FunnelStage } from "./AdoptionFunnel";

const stage = (label: string, value: number): FunnelStage => ({
  label,
  value,
  color: "#3f6ed8",
  ink: "light",
});

describe("AdoptionFunnel", () => {
  it("shows each stage as a share of the organizations created, with its count", () => {
    render(
      <AdoptionFunnel label={"Funnel"} stages={[stage("Created", 160), stage("Connected", 57)]} />,
    );

    const [created, connected] = screen.getAllByRole("listitem");
    expect(within(created).getByText("100.0%")).toBeInTheDocument();
    expect(within(connected).getByText("35.6%")).toBeInTheDocument();
    expect(within(connected).getByText("Connected")).toBeInTheDocument();
    expect(within(connected).getByText("57")).toBeInTheDocument();
  });

  it("numbers the stages from the top", () => {
    render(
      <AdoptionFunnel label={"Funnel"} stages={[stage("Created", 3), stage("Connected", 1)]} />,
    );

    const [, connected] = screen.getAllByRole("listitem");
    expect(within(connected).getByText("2")).toBeInTheDocument();
  });

  it("shows a zero share rather than no number when nothing was created", () => {
    render(
      <AdoptionFunnel label={"Funnel"} stages={[stage("Created", 0), stage("Connected", 0)]} />,
    );

    expect(screen.getAllByText("0.0%")).toHaveLength(2);
  });
});

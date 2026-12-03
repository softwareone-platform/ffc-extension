import type { ComponentProps } from "react";

import { useQuery } from "@tanstack/react-query";
import { render, screen } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";

import type { InlineNotification } from "@swo/design-system/notification";

import { createQueryClientWrapper } from "~test-utils";

import { Dashboard } from "./Dashboard";

jest.mock("@swo/design-system/loading-spinner", () => ({ LoadingSpinner: () => null }));
jest.mock("@swo/design-system/notification", () => ({
  InlineNotification: ({
    messageText,
  }: Pick<ComponentProps<typeof InlineNotification>, "messageText">) => <p>{messageText}</p>,
}));
jest.mock("./components/FilterSidebar", () => ({ FilterSidebar: () => <aside /> }));

// A tab whose query never answers, so it stays in flight for the whole test.
function PendingTab({ queryKey }: { queryKey: string[] }) {
  useQuery({ queryKey, queryFn: () => new Promise<never>(() => undefined) });
  return <h2>tab</h2>;
}

function renderDashboard(queryKey: string[]) {
  render(
    <MemoryRouter>
      <Routes>
        <Route element={<Dashboard />}>
          <Route index element={<PendingTab queryKey={queryKey} />} />
        </Route>
      </Routes>
    </MemoryRouter>,
    { wrapper: createQueryClientWrapper() },
  );
}

describe("Dashboard", () => {
  it("shows the sidebar, the mock data notice and the open tab", () => {
    renderDashboard(["Other"]);

    expect(screen.getByRole("complementary")).toBeInTheDocument();
    expect(screen.getByText("mockDataNotice")).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "tab" })).toBeInTheDocument();
  });

  it("covers the tab while a dashboard query is in flight", () => {
    renderDashboard(["Dashboard", "adoption"]);

    expect(screen.getByRole("status")).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "tab" })).toBeInTheDocument();
  });

  it("leaves the tab uncovered while only another feature's query is in flight", () => {
    renderDashboard(["Other"]);

    expect(screen.queryByRole("status")).not.toBeInTheDocument();
  });
});

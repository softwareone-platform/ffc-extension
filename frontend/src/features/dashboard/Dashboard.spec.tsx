import type { ComponentProps } from "react";

import { useQuery } from "@tanstack/react-query";
import { render, screen } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";

import type { InlineNotification } from "@swo/design-system/notification";

import type { AccountType } from "~api/ffc-api-model";
import { createQueryClientWrapper } from "~test-utils";
import { mockUserRoleModule, mockUseUserRole } from "~test-utils/mocks/userRole";

import { Dashboard } from "./Dashboard";
import { SEGMENTS } from "./paths";

type MockTopBarProps = ComponentProps<
  typeof import("@swo/design-system/navigation").Navigation.TopBar
>;

const mockTopBar = jest.fn() as jest.MockedFunction<(props: MockTopBarProps) => void>;

jest.mock("@swo/design-system/loading-spinner", () => ({ LoadingSpinner: () => null }));
jest.mock("@swo/design-system/navigation", () => ({
  Navigation: {
    TopBar: (props: MockTopBarProps) => {
      mockTopBar(props);
      return <nav />;
    },
  },
}));
jest.mock("@swo/design-system/notification", () => ({
  InlineNotification: ({
    messageText,
  }: Pick<ComponentProps<typeof InlineNotification>, "messageText">) => <p>{messageText}</p>,
}));
jest.mock("~shared/hooks/useUserRole", () => mockUserRoleModule);
jest.mock("./components/FilterSidebar", () => ({ FilterSidebar: () => <aside /> }));

// A tab whose query never answers, so it stays in flight for the whole test.
function PendingTab({ queryKey }: { queryKey: string[] }) {
  useQuery({ queryKey, queryFn: () => new Promise<never>(() => undefined) });
  return <h2>tab</h2>;
}

function renderDashboard(queryKey: string[], role: AccountType = "admin") {
  mockUseUserRole.mockReturnValue({ user: null, role });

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

  it.each<AccountType>(["admin", "operations"])(
    "lists the Users & Access tab after Adoption for the %s role",
    (role) => {
      renderDashboard(["Other"], role);

      const paths = mockTopBar.mock.lastCall![0].items!.map((item) => item.path);
      expect(paths).toEqual([SEGMENTS.adoption, SEGMENTS.access]);
    },
  );

  it("leaves the Users & Access tab off the bar for an affiliate, who cannot open it", () => {
    renderDashboard(["Other"], "affiliate");

    const paths = mockTopBar.mock.lastCall![0].items!.map((item) => item.path);
    expect(paths).toEqual([SEGMENTS.adoption]);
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

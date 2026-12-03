import { useIsFetching } from "@tanstack/react-query";
import { Outlet } from "react-router-dom";

import { LoadingSpinner } from "@swo/design-system/loading-spinner";
import { Navigation } from "@swo/design-system/navigation";
import { InlineNotification } from "@swo/design-system/notification";

import { useFixedT } from "~shared/hooks/useFixedT";
import { useUserRole } from "~shared/hooks/useUserRole";

import { ACCESS_TAB_ROLES } from "./accessRoles";
import { DashboardFiltersProvider } from "./components/DashboardFiltersProvider";
import { FilterSidebar } from "./components/FilterSidebar";
import { SEGMENTS } from "./paths";

export function Dashboard() {
  return (
    <DashboardFiltersProvider>
      <div className={"ffc-workspace"}>
        <div className={"ffc-workspace__main"}>
          <FilterSidebar />
          <DashboardContent />
        </div>
      </div>
    </DashboardFiltersProvider>
  );
}

// Lives inside the provider so `useIsFetching` can observe the dashboard queries. The overlay
// paints only while a `["Dashboard", ...]` query is in flight — react-query's
// `keepPreviousData` keeps the prior payload rendered underneath, so the overlay reads as a
// "refreshing" state rather than a full reload.
function DashboardContent() {
  const tDashboard = useFixedT("dashboard");
  const tTabs = useFixedT("dashboard:tabs");
  const { role } = useUserRole();
  const fetchingCount = useIsFetching({ queryKey: ["Dashboard"] });
  const isFetching = fetchingCount > 0;

  // A tab the role cannot open stays off the bar.
  const topBarItems = [
    { label: tTabs("adoption"), path: SEGMENTS.adoption },
    ...(role && ACCESS_TAB_ROLES.includes(role)
      ? [{ label: tTabs("access"), path: SEGMENTS.access }]
      : []),
  ];

  return (
    <div className={"ffc-workspace__content"}>
      <Navigation.TopBar items={topBarItems} />
      {/* Every metric is counted from `mock/organizations.json` until the dashboard API ships — remove with it. */}
      <div className={"ffc-workspace__notice"}>
        <InlineNotification
          status={"warning"}
          isToShowCloseButton
          messageText={tDashboard("mockDataNotice")}
        />
      </div>
      <Outlet />
      {isFetching && (
        <div className={"ffc-workspace__overlay"} role={"status"} aria-live={"polite"}>
          <LoadingSpinner />
        </div>
      )}
    </div>
  );
}

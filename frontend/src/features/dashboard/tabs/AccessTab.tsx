import { useMemo } from "react";

import { ChartLegend, DonutChart, XyChart } from "~shared/components/charts";
import { Panel } from "~shared/components/panel";
import { RouteGuard } from "~shared/components/RouteGuard";
import { useFixedT } from "~shared/hooks/useFixedT";

import { ACCESS_TAB_ROLES } from "../accessRoles";
import { AccessMetrics, LOGIN_WINDOWS, useAccessMetricsApi } from "../api";
import { CHART_HEIGHT, LOGIN_RECENCY_DONUT_COLORS, LOGIN_RECENCY_SERIES } from "../chartConfig";
import { StatList } from "../components/StatList";
import { formatCount } from "../formatCount";
import { LoginRecency, loginRecency } from "../loginRecency";
import { AccessUsersGrid } from "./AccessUsersGrid";

export function AccessTab() {
  return (
    <RouteGuard allowedRoles={ACCESS_TAB_ROLES}>
      <AccessTabContent />
    </RouteGuard>
  );
}

function AccessTabContent() {
  const { data } = useAccessMetricsApi();

  return data ? <AccessPanels data={data} /> : null;
}

function AccessPanels({ data }: { data: AccessMetrics }) {
  const tActivity = useFixedT("dashboard:access:userActivity");
  const tWindows = useFixedT("dashboard:access:userActivity:windows");
  const tAccess = useFixedT("dashboard:access");
  const { userActivity, topOrganizationsByActiveUsers } = data;

  const share = (count: number) =>
    tActivity("share", {
      percent: userActivity.users === 0 ? 0 : Math.round((count / userActivity.users) * 100),
    });

  // Chart data is memoised: a new array on every render would redraw the chart.
  const recencySlices = useMemo(() => {
    const recency = loginRecency(userActivity);
    return LOGIN_RECENCY_SERIES.map(({ field, name }) => ({
      category: name,
      value: recency[field as LoginRecency],
    }));
  }, [userActivity]);

  const topOrganizationRows = useMemo(
    () =>
      topOrganizationsByActiveUsers.map((organization) => ({
        organization: organization.organizationName,
        ...loginRecency(organization),
      })),
    [topOrganizationsByActiveUsers],
  );

  return (
    <div className={"ffc-tab-stack"}>
      <div className={"ffc-panel-grid"}>
        {/* In each panel of the row the last child takes the height the tallest one sets. */}
        <Panel title={tActivity("title")} className={"ffc-panel--span-4 ffc-panel--fill"}>
          <StatList
            rows={[
              ...LOGIN_WINDOWS.map((window) => ({
                label: tWindows(window),
                value: formatCount(userActivity[window]),
                note: share(userActivity[window]),
              })),
              {
                label: tActivity("never"),
                value: formatCount(userActivity.never),
                note: share(userActivity.never),
              },
              {
                label: tActivity("users"),
                value: formatCount(userActivity.users),
                note: share(userActivity.users),
                isTotal: true,
              },
            ]}
          />
        </Panel>

        <Panel title={tAccess("activeUsers:title")} className={"ffc-panel--span-3 ffc-panel--fill"}>
          <ChartLegend items={LOGIN_RECENCY_SERIES} layout={"horizontal"} />
          <DonutChart
            data={recencySlices}
            colors={LOGIN_RECENCY_DONUT_COLORS}
            height={CHART_HEIGHT.md}
            centerLabel={{
              value: formatCount(userActivity.users),
              caption: tActivity("users"),
            }}
          />
        </Panel>

        <Panel
          title={tAccess("topOrganizations:title")}
          className={"ffc-panel--span-5 ffc-panel--fill"}
        >
          <ChartLegend items={LOGIN_RECENCY_SERIES} layout={"horizontal"} />
          <XyChart
            data={topOrganizationRows}
            categoryField={"organization"}
            series={LOGIN_RECENCY_SERIES}
            height={CHART_HEIGHT.lg}
            horizontal
            stacked
          />
        </Panel>

        <Panel title={tAccess("userList:title")} className={"ffc-panel--full"}>
          <AccessUsersGrid rows={data.userRows} />
        </Panel>
      </div>
    </div>
  );
}

import { useMemo } from "react";

import { ChartLegend, XyChart } from "~shared/components/charts";
import { Panel } from "~shared/components/panel";
import { RouteGuard } from "~shared/components/RouteGuard";
import { useFixedT } from "~shared/hooks/useFixedT";

import { ACCESS_TAB_ROLES } from "../accessRoles";
import {
  AccessMetrics,
  BILLING_STATUSES,
  CLOUD_PROVIDERS,
  CloudProvider,
  ENGAGEMENT_LEVELS,
  useAccessMetricsApi,
} from "../api";
import {
  CHART_HEIGHT,
  ENGAGEMENT_BY_PLAN_SERIES,
  HYPERSCALER_COMBINATION_SERIES,
} from "../chartConfig";
import { useDashboardFilters } from "../components/DashboardFiltersContext";
import { MetricPanel } from "../components/MetricPanel";
import { formatCount } from "../formatCount";
import { AccessOrganizationsGrid } from "./AccessOrganizationsGrid";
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
  const tEngagement = useFixedT("dashboard:access:engagement");
  const tLevels = useFixedT("dashboard:access:engagement:levels");
  const tTiles = useFixedT("dashboard:access:engagement:tiles");
  const tHyperscalers = useFixedT("dashboard:access:hyperscalers");
  const tAccess = useFixedT("dashboard:access");
  const tProvider = useFixedT("dashboard:filters:provider");
  const { filters } = useDashboardFilters();

  // Chart rows are memoised: a new array on every render would redraw the chart.
  const engagementRows = useMemo(
    () => ENGAGEMENT_LEVELS.map((level) => ({ level: tLevels(level), ...data.engagement[level] })),
    [data, tLevels],
  );

  // A tile per provider the sidebar picks, all of them when it picks none.
  const shownProviders = CLOUD_PROVIDERS.filter(
    (provider) => filters.providers.length === 0 || filters.providers.includes(provider),
  );
  const showsOneProvider = shownProviders.length === 1;

  const combinationRows = useMemo(() => {
    function label(providers: CloudProvider[]) {
      const names = providers.map((provider) => tProvider(provider));
      if (names.length === 0) return tHyperscalers("none");
      // "only" is said against the other hyperscalers on show; one picked alone has none.
      return names.length === 1 && !showsOneProvider
        ? tHyperscalers("only", { provider: names[0] })
        : names.join(" + ");
    }

    return data.hyperscalers.combinations.map(({ providers, organizations }) => ({
      combination: label(providers),
      organizations,
    }));
  }, [data, showsOneProvider, tHyperscalers, tProvider]);

  return (
    <div className={"ffc-tab-stack"}>
      <div className={"ffc-panel-grid"}>
        <MetricPanel
          title={tEngagement("title")}
          kpis={ENGAGEMENT_LEVELS.map((level) => ({
            label: tTiles(level),
            value: formatCount(
              BILLING_STATUSES.reduce((sum, plan) => sum + data.engagement[level][plan], 0),
            ),
          }))}
          trend={
            <>
              <XyChart
                data={engagementRows}
                categoryField={"level"}
                series={ENGAGEMENT_BY_PLAN_SERIES}
                height={CHART_HEIGHT.sm}
                stacked
              />
              <ChartLegend items={ENGAGEMENT_BY_PLAN_SERIES} layout={"horizontal"} />
            </>
          }
        />

        <MetricPanel
          title={tHyperscalers("title")}
          // Plain tiles: the tab's own picks are ones the Organizations list cannot open on.
          kpis={shownProviders.map((provider) => ({
            label: tProvider(provider),
            value: formatCount(data.hyperscalers.organizations[provider]),
          }))}
          trend={
            <XyChart
              data={combinationRows}
              categoryField={"combination"}
              series={HYPERSCALER_COMBINATION_SERIES}
              height={CHART_HEIGHT.md}
              horizontal
            />
          }
        />

        <Panel title={tAccess("organizations:title")} className={"ffc-panel--full"}>
          <AccessOrganizationsGrid rows={data.organizationRows} />
        </Panel>

        <Panel title={tAccess("userList:title")} className={"ffc-panel--full"}>
          <AccessUsersGrid rows={data.userRows} />
        </Panel>
      </div>
    </div>
  );
}

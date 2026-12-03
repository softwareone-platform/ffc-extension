import { ListFilters, organizationsWithFilters } from "~organizations/list/filteredListLink";
import { ChartLegend, DonutChart, XyChart } from "~shared/components/charts";
import { Panel } from "~shared/components/panel";
import { useFixedT } from "~shared/hooks/useFixedT";

import { ORGANISATION_STATUSES, useAdoptionMetricsApi } from "../api";
import { toCssColor } from "../chartColors";
import {
  CHART_HEIGHT,
  DATASOURCE_PROVIDER_SERIES,
  FUNNEL_SERIES,
  STATUS_COLOR,
  STATUS_SERIES,
  TRIAL_VS_PAID_DONUT_COLORS,
  TRIAL_VS_PAID_TREND_SERIES,
} from "../chartConfig";
import { useDashboardFilters } from "../components/DashboardFiltersContext";
import { MetricPanel } from "../components/MetricPanel";
import { PanelOrganizationsLink } from "../components/PanelOrganizationsLink";
import { NoDatasourcesGrid } from "./NoDatasourcesGrid";
import { TopSpendGrid } from "./TopSpendGrid";

// The follow-up table lists active organizations only, whatever status the sidebar picks.
const ACTIVE_WITHOUT_DATASOURCES = { statuses: ["active"], datasources: "none" } as const;

const formatCount = (n: number) => n.toLocaleString("en-US");

export function AdoptionTab() {
  const tDashboard = useFixedT("dashboard");
  const tAdoption = useFixedT("dashboard:adoption");
  const tLink = useFixedT("dashboard:filters:organizationsLink");
  const { data } = useAdoptionMetricsApi();
  const { filters } = useDashboardFilters();

  if (!data) {
    return null;
  }

  // A tile opens the Organizations list on the sidebar's picks, narrowed to what it counts.
  const tileLink = (narrowTo: Partial<ListFilters>) => ({
    linkTo: organizationsWithFilters({ ...filters, ...narrowTo }, tLink("viewTitle")),
    tag: tDashboard("mockTag"),
  });

  const organizationsLink = (
    <PanelOrganizationsLink
      label={tAdoption("showInOrganizations")}
      tag={tDashboard("mockTag")}
      viewTitle={tLink("viewTitle")}
    />
  );

  // A tile and a legend entry per status the sidebar picks, all of them when it picks none.
  const shownStatuses = ORGANISATION_STATUSES.filter(
    (status) => filters.statuses.length === 0 || filters.statuses.includes(status),
  );
  // Each tile opens the Organizations list on its status, with the sidebar's other picks.
  const statusTiles = shownStatuses.map((status) => ({
    label: tAdoption(`overview:${status}`),
    value: formatCount(data.organizationsOverview[status]),
    color: toCssColor(STATUS_COLOR[status]),
    linkTo: organizationsWithFilters({ ...filters, statuses: [status] }, tLink("viewTitle")),
  }));
  const statusLegendItems = shownStatuses.map((status) => ({
    name: tAdoption(`overview:${status}`),
    color: STATUS_COLOR[status],
  }));

  return (
    <div className={"ffc-tab-stack"}>
      <div className={"ffc-panel-grid"}>
        <MetricPanel
          title={tAdoption("statusBreakdown:title")}
          kpis={statusTiles}
          trend={
            <>
              <XyChart
                data={data.organizationsOverview.byStatus}
                categoryField={"month"}
                series={STATUS_SERIES}
                height={CHART_HEIGHT.sm}
                stacked
              />
              <ChartLegend items={statusLegendItems} layout={"horizontal"} />
            </>
          }
        />

        <MetricPanel
          title={tAdoption("datasources:title")}
          action={organizationsLink}
          kpis={[
            {
              label: tAdoption("datasources:datasourceCount"),
              value: formatCount(data.datasources.datasourceCount),
              ...tileLink({ datasources: "connected" }),
            },
            {
              label: tAdoption("datasources:orgsWithDatasources"),
              value: formatCount(data.datasources.orgsWithDatasources),
              ...tileLink({ datasources: "connected" }),
            },
            {
              label: tAdoption("datasources:orgsWithoutDatasources"),
              value: formatCount(data.datasources.orgsWithoutDatasources),
              trend: "down",
              ...tileLink({ datasources: "none" }),
            },
          ]}
          trend={
            <>
              <XyChart
                data={data.datasources.byProvider}
                categoryField={"period"}
                series={DATASOURCE_PROVIDER_SERIES}
                height={CHART_HEIGHT.sm}
                stacked
              />
              <ChartLegend items={DATASOURCE_PROVIDER_SERIES} layout={"horizontal"} />
            </>
          }
        />

        <Panel
          title={tAdoption("noDatasources:title")}
          className={"ffc-panel--span-7"}
          // Nothing to show all of when the sidebar's picks leave the table empty.
          action={
            data.organizationsWithoutDatasources.length > 0 && (
              <PanelOrganizationsLink
                label={tAdoption("noDatasources:showAll", {
                  count: data.organizationsWithoutDatasources.length,
                })}
                tag={tDashboard("mockTag")}
                viewTitle={tAdoption("noDatasources:viewTitle")}
                narrowTo={ACTIVE_WITHOUT_DATASOURCES}
              />
            )
          }
        >
          <NoDatasourcesGrid rows={data.organizationsWithoutDatasources} />
        </Panel>

        <Panel
          title={tAdoption("topSpend:title")}
          className={"ffc-panel--span-5"}
          action={organizationsLink}
        >
          <TopSpendGrid rows={data.topOrganizationsBySpend} />
        </Panel>

        <MetricPanel
          title={tAdoption("trialVsPaid:title")}
          action={organizationsLink}
          kpis={[
            {
              label: tAdoption("trialVsPaid:paid"),
              value: formatCount(data.trialVsPaid.paid),
              ...tileLink({ billingStatuses: ["paid"] }),
            },
            {
              label: tAdoption("trialVsPaid:trial"),
              value: formatCount(data.trialVsPaid.trial),
              ...tileLink({ billingStatuses: ["trial"] }),
            },
          ]}
          trend={
            <>
              <XyChart
                data={data.trialVsPaid.monthlyTrend}
                categoryField={"month"}
                series={TRIAL_VS_PAID_TREND_SERIES}
                height={CHART_HEIGHT.xs}
              />
              <ChartLegend items={TRIAL_VS_PAID_TREND_SERIES} layout={"horizontal"} />
            </>
          }
          asideLabel={tAdoption("trialVsPaid:distribution")}
          aside={
            <DonutChart
              data={data.trialVsPaid.distribution}
              colors={TRIAL_VS_PAID_DONUT_COLORS}
              centerLabel={{
                value: formatCount(data.trialVsPaid.paid + data.trialVsPaid.trial),
                caption: tAdoption("trialVsPaid:totalCaption"),
              }}
            />
          }
        />

        <MetricPanel
          title={tAdoption("funnel:title")}
          description={tAdoption("funnel:description")}
        >
          <XyChart
            data={data.adoptionFunnel}
            categoryField={"month"}
            series={FUNNEL_SERIES}
            height={CHART_HEIGHT.lg}
          />
          <ChartLegend items={FUNNEL_SERIES} layout={"horizontal"} />
        </MetricPanel>
      </div>
    </div>
  );
}

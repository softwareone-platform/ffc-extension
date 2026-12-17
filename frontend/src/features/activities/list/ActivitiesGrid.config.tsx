import { useMemo } from "react";

import { Link } from "react-router-dom";

import { Avatar } from "@swo/design-system/avatar";
import { EntityReference } from "@swo/design-system/entity-reference";
import {
  GridCellSimple,
  GridColumnDefinition,
  GridFieldDefinition,
  GridViewDefinition,
  UseAsyncGridConfig,
  useGridAsync,
} from "@swo/design-system/grid";
import { NO_VALUE } from "@swo/design-system/utils";
import { Paths } from "@swo/rql-client";

import { useActivitiesApi } from "~activities/api";
import { ActivityLogRead } from "~api/ffc-api-model/types.gen";
import { Status } from "~shared/components/entity-status-chip";
import { GridCellDate } from "~shared/components/grid/GridCellDate";
import { useFixedT } from "~shared/hooks/useFixedT";
import { useGridIdentity } from "~shared/hooks/useGridIdentity";
import { useGridInfoDialogConfiguration } from "~shared/hooks/useGridInfoDialogConfiguration";
import { useReactQueryRqlGrid } from "~shared/hooks/useReactQueryRqlGrid";
import { mapAxiosResponseDataList } from "~shared/utils/mapAxiosResponseDataList";

type Columns = Array<
  Omit<GridColumnDefinition<ActivityLogRead>, "fields"> & {
    fields: Paths<ActivityLogRead>[];
  }
>;

export function useColumns(): Columns {
  const tColumns = useFixedT("shared:grid:columns");

  return useMemo(() => {
    return [
      {
        name: "id",
        title: tColumns("id"),
        fields: ["id"],
        cell: (item: ActivityLogRead) => (
          <GridCellSimple>
            <Link to={`${item.id}`}>{item.id}</Link>
          </GridCellSimple>
        ),
        initialWidth: 250,
      },
      {
        name: "recordedAt",
        title: tColumns("recordedAt"),
        fields: ["events.recorded.at"],
        cell: (item: ActivityLogRead) => <GridCellDate value={item.events.recorded.at} />,
        initialWidth: 150,
      },
      {
        name: "actor",
        title: tColumns("actor"),
        fields: ["events.recorded.by.name", "events.recorded.by.id", "events.recorded.by.type"],
        cell: (item: ActivityLogRead) =>
          item.events.recorded.by?.id ? (
            <EntityReference
              primaryContent={item.events.recorded.by.name}
              secondaryContent={item.events.recorded.by.id}
              icon={
                <Avatar
                  text={(item.events.recorded.by?.id as string) || NO_VALUE}
                  size={32}
                  isToUseJdenticon={true}
                />
              }
            />
          ) : (
            NO_VALUE
          ),
        initialWidth: 200,
      },
      {
        name: "actionName",
        title: tColumns("actionName"),
        fields: ["action"],
        cell: (item: ActivityLogRead) => <GridCellSimple>{item.action}</GridCellSimple>,
        initialWidth: 250,
      },
      {
        name: "message",
        title: tColumns("message"),
        fields: ["message"],
        cell: (item: ActivityLogRead) => <GridCellSimple>{item.message}</GridCellSimple>,
        initialWidth: 350,
      },
      {
        name: "status",
        title: tColumns("status"),
        fields: ["status"],
        cell: (item: ActivityLogRead) => (
          <GridCellSimple>
            <Status status={item.status}></Status>
          </GridCellSimple>
        ),
        initialWidth: 150,
      },
    ];
  }, [tColumns]);
}

export function useFields() {
  const tFields = useFixedT("shared:grid:fields");
  const tStatus = useFixedT("shared:activities:status");
  const tType = useFixedT("shared:activities:type");

  return useMemo(
    (): GridFieldDefinition[] => [
      {
        title: tFields("id"),
        name: "id",
      },
      {
        title: tFields("actionName"),
        name: "action",
      },
      {
        title: tFields("recordedAt"),
        name: "events.recorded.at",
        type: "date",
      },
      {
        title: tFields("actorName"),
        name: "events.recorded.by.name",
      },
      {
        title: tFields("actorType"),
        name: "events.recorded.by.type",
        type: "list",
        options: [
          { label: tType("user"), value: "user" },
          { label: tType("system"), value: "system" },
          { label: tType("app"), value: "app" },
        ],
      },
      {
        title: tFields("actorId"),
        name: "events.recorded.by.id",
      },
      {
        title: tFields("message"),
        name: "message",
      },
      {
        title: tFields("status"),
        name: "status",
        type: "list",
        options: [
          { label: tStatus("in_progress"), value: "in_progress" },
          { label: tStatus("completed"), value: "completed" },
          { label: tStatus("abandoned"), value: "abandoned" },
        ],
      },
    ],
    [tFields, tStatus, tType],
  );
}

export function useViews() {
  const tViews = useFixedT("shared:grid:views");

  return useMemo(
    (): GridViewDefinition[] => [
      {
        name: "recentLogs",
        title: tViews("default"),
        configuration: {
          filters: null,
          sort: [{ field: "events.recorded.at", direction: "desc" }],
        },
      },
    ],
    [tViews],
  );
}

export function useAsyncOptions() {
  const { list } = useActivitiesApi();
  const baseQueryKey: unknown[] = ["ActivitiesList"];
  return useReactQueryRqlGrid<ActivityLogRead, Awaited<ReturnType<typeof list>>>(
    baseQueryKey,
    (query) => ({
      queryKey: [baseQueryKey, query.toString()],
      queryFn: () => list(query),
      select: mapAxiosResponseDataList<ActivityLogRead>,
    }),
  );
}

export function useGridConfig() {
  const columns = useColumns();
  const fields = useFields();
  const views = useViews();
  const asyncOptions = useAsyncOptions();
  const gridInfoDialogConfig = useGridInfoDialogConfiguration();
  const identity = useGridIdentity("activities-list");

  const config = useMemo(
    () =>
      ({
        ...identity,
        columns,
        fields,
        views,
        isDefaultView: false,
        selectedView: "recentLogs",
        ...gridInfoDialogConfig,
        ...asyncOptions,
      }) as UseAsyncGridConfig<ActivityLogRead>,
    [identity, columns, fields, asyncOptions, gridInfoDialogConfig, views],
  );

  const gridProps = useGridAsync(config);
  return { silentRefresh: asyncOptions.silentRefresh, refresh: asyncOptions.refresh, ...gridProps };
}

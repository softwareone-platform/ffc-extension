import { useCallback, useMemo } from "react";

import {
  GridCellDateTime,
  GridCellSimple,
  GridColumnDefinition,
  GridEvents,
  GridFieldDefinition,
  GridInMemoryConfig,
  useGridInMemory,
} from "@swo/design-system/grid";
import { Paths } from "@swo/rql-client";

import { ChangeRecordRead } from "~api/ffc-api-model/types.gen";
import { ChangeRecordAction } from "~features/activities/api/model";
import { ChangeRecordStatus } from "~features/activities/components/ChangeRecordStatus";
import { GridCellDynamicActions } from "~shared/components/grid/GridCellDynamicActions";
import { useFixedT } from "~shared/hooks/useFixedT";
import { useGridIdentity } from "~shared/hooks/useGridIdentity";
import { useGridInfoDialogConfiguration } from "~shared/hooks/useGridInfoDialogConfiguration";

type Columns = Array<
  Omit<GridColumnDefinition<ChangeRecordRead>, "fields"> & {
    fields: Paths<ChangeRecordRead>[];
  }
>;

export function useColumns(): Columns {
  const tColumns = useFixedT("shared:grid:columns");
  const tActions = useFixedT("shared:grid:actions");

  return useMemo(() => {
    return [
      {
        name: "recordedAt",
        title: tColumns("recordedAt"),
        fields: ["recorded_at"],
        cell: (item: ChangeRecordRead) => <GridCellDateTime date={item.recorded_at} />,
        initialWidth: 250,
      },
      {
        name: "objectType",
        title: tColumns("objectType"),
        fields: ["object_type"],
        cell: (item: ChangeRecordRead) => <GridCellSimple>{item.object_type}</GridCellSimple>,
        initialWidth: 250,
      },
      {
        name: "objectId",
        title: tColumns("objectId"),
        fields: ["object_id"],
        cell: (item: ChangeRecordRead) => <GridCellSimple>{item.object_id}</GridCellSimple>,
        initialWidth: 250,
      },
      {
        name: "status",
        title: tColumns("status"),
        fields: ["before", "after"],
        cell: (item: ChangeRecordRead) => (
          <GridCellSimple>
            <ChangeRecordStatus changeRecord={item} />
          </GridCellSimple>
        ),
        initialWidth: 250,
      },
      {
        name: "actions",
        title: tColumns("actions"),
        fields: [],
        cell: (item: ChangeRecordRead) => (
          <GridCellDynamicActions<ChangeRecordRead>
            item={item}
            actions={[
              {
                label: tActions("review"),
                value: "review",
              },
            ]}
          />
        ),
        initialWidth: 125,
        isScalable: false,
      },
    ];
  }, [tColumns, tActions]);
}

export function useFields() {
  const tFields = useFixedT("shared:grid:fields");

  return useMemo(
    (): GridFieldDefinition[] => [
      {
        title: tFields("recorded_at"),
        name: "recorded_at",
        type: "date",
      },
      {
        title: tFields("object_type"),
        name: "object_type",
      },
      {
        title: tFields("object_id"),
        name: "object_id",
      },
    ],
    [tFields],
  );
}

export function useGridConfig(
  data: ChangeRecordRead[],
  onAction?: (action: ChangeRecordAction, item: ChangeRecordRead) => void,
) {
  const columns = useColumns();
  const fields = useFields();
  const gridInfoDialogConfig = useGridInfoDialogConfiguration();
  const identity = useGridIdentity("change-records-list");

  const onGridActionEvent = useCallback(
    (event: GridEvents) => {
      if (event.type === "RowActionTriggered") {
        onAction?.(event.data.action as ChangeRecordAction, event.data.item as ChangeRecordRead);
      }
    },
    [onAction],
  );

  const config = useMemo(
    () =>
      ({
        ...identity,
        columns,
        fields,
        isDefaultView: true,
        defaultViewConfiguration: {
          sort: [{ field: "recorded_at", direction: "desc" }],
        },
        ...gridInfoDialogConfig,
        onEvent: onGridActionEvent,
        isToHideFooter: data.length <= 10,
      }) as GridInMemoryConfig<ChangeRecordRead>,
    [identity, columns, fields, gridInfoDialogConfig, data.length, onGridActionEvent],
  );

  return useGridInMemory(data ?? [], config);
}

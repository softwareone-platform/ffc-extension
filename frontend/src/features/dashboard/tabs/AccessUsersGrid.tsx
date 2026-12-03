import { useMemo } from "react";

import { Chip } from "@swo/design-system/chip";
import {
  Grid,
  GridCellSimple,
  GridCellTitleSubtitle,
  GridColumnDefinition,
  GridFieldDefinition,
  GridFieldSortOperation,
  useGridInMemory,
} from "@swo/design-system/grid";

import { GridCellDate } from "~shared/components/grid/GridCellDate";
import { useFixedT } from "~shared/hooks/useFixedT";
import { useGridInfoDialogConfiguration } from "~shared/hooks/useGridInfoDialogConfiguration";

import { AccessUserRow } from "../api/model";
import { CellTexts } from "../components/clipboardTable";
import { COMPACT_GRID_TOOLBAR } from "../components/compactGridToolbar";
import { CopyNotice } from "../components/CopyNotice";
import { LoginDateCell } from "../components/LoginDateCell";
import { useClipboardExport } from "../components/useClipboardExport";

// Most recent login first; the users who never logged in end the list.
const INITIAL_SORT: GridFieldSortOperation[] = [{ field: "lastLogin", direction: "desc" }];

export function AccessUsersGrid({ rows }: { rows: AccessUserRow[] }) {
  const tColumns = useFixedT("dashboard:access:userList:columns");
  const tUserTypes = useFixedT("shared:grid:userTypes");

  const columns = useMemo(
    (): GridColumnDefinition<AccessUserRow>[] => [
      {
        name: "name",
        title: tColumns("name"),
        fields: ["name", "email"],
        initialWidth: 240,
        cell: (item) => <GridCellTitleSubtitle title={item.name} subtitle={item.email} />,
      },
      {
        name: "organizationName",
        title: tColumns("organizationName"),
        fields: ["organizationName", "organizationId"],
        initialWidth: 200,
        cell: (item) => (
          <GridCellTitleSubtitle title={item.organizationName} subtitle={item.organizationId} />
        ),
      },
      {
        name: "isAdmin",
        title: tColumns("isAdmin"),
        initialWidth: 130,
        cell: (item) => (
          <GridCellSimple>
            <Chip
              label={item.isAdmin ? tUserTypes("admin") : tUserTypes("user")}
              color={item.isAdmin ? "success" : "gray"}
            />
          </GridCellSimple>
        ),
      },
      {
        name: "createdAt",
        title: tColumns("createdAt"),
        initialWidth: 150,
        cell: (item) => <GridCellDate value={item.createdAt} />,
      },
      {
        name: "lastLogin",
        title: tColumns("lastLogin"),
        initialWidth: 150,
        cell: (item) => <LoginDateCell value={item.lastLogin} />,
      },
    ],
    [tColumns, tUserTypes],
  );

  const fields = useMemo(
    (): GridFieldDefinition[] => [
      { name: "name", title: tColumns("name"), type: "text" },
      { name: "email", title: tColumns("email"), type: "text" },
      { name: "organizationName", title: tColumns("organizationName"), type: "text" },
      { name: "organizationId", title: tColumns("organizationId"), type: "text" },
      {
        name: "isAdmin",
        title: tColumns("isAdmin"),
        type: "list",
        // A list filter compares the row's value as text.
        options: [
          { value: "true", label: tUserTypes("admin") },
          { value: "false", label: tUserTypes("user") },
        ],
      },
      { name: "createdAt", title: tColumns("createdAt"), type: "date" },
      { name: "lastLogin", title: tColumns("lastLogin"), type: "date" },
    ],
    [tColumns, tUserTypes],
  );

  const texts = useMemo(
    (): CellTexts<AccessUserRow> => ({
      isAdmin: (row) => (row.isAdmin ? tUserTypes("admin") : tUserTypes("user")),
    }),
    [tUserTypes],
  );
  const { exportConfiguration, result } = useClipboardExport(texts);
  // A read-only list: the default dialog offers to create an item.
  const { noDataConfiguration } = useGridInfoDialogConfiguration();

  const gridProps = useGridInMemory<AccessUserRow>(rows, {
    id: "grid__dashboard-access-users",
    columns,
    fields,
    sort: INITIAL_SORT,
    export: exportConfiguration,
    noDataConfiguration,
    toolbar: COMPACT_GRID_TOOLBAR,
  });

  return (
    <>
      <CopyNotice result={result} />
      <Grid<AccessUserRow> {...gridProps} />
    </>
  );
}

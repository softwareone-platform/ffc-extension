import { useCallback, useMemo } from "react";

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
import { NO_VALUE } from "@swo/design-system/utils";

import { useFixedT } from "~shared/hooks/useFixedT";
import { useGridInfoDialogConfiguration } from "~shared/hooks/useGridInfoDialogConfiguration";

import {
  AccessOrganizationRow,
  BILLING_STATUSES,
  ENGAGEMENT_LEVELS,
  ORGANISATION_STATUSES,
} from "../api/model";
import { BILLING_CHIP_COLORS, ENGAGEMENT_CHIP_COLORS, STATUS_CHIP_COLORS } from "../chipColors";
import { CellTexts } from "../components/clipboardTable";
import { COMPACT_GRID_TOOLBAR } from "../components/compactGridToolbar";
import { CopyNotice } from "../components/CopyNotice";
import { LoginDateCell } from "../components/LoginDateCell";
import { useClipboardExport } from "../components/useClipboardExport";

// Most recently used first; the organizations nobody logs in to end the list.
const INITIAL_SORT: GridFieldSortOperation[] = [{ field: "lastLogin", direction: "desc" }];

export function AccessOrganizationsGrid({ rows }: { rows: AccessOrganizationRow[] }) {
  const tColumns = useFixedT("dashboard:access:organizations:columns");
  const tLevels = useFixedT("dashboard:access:engagement:levels");
  const tStatus = useFixedT("dashboard:filters:status");
  const tBilling = useFixedT("dashboard:filters:billing");
  const tProvider = useFixedT("dashboard:filters:provider");

  // The grid's cell and the copy name an organization's providers the same way.
  const providerNames = useCallback(
    (row: AccessOrganizationRow) => row.providers.map((provider) => tProvider(provider)).join(", "),
    [tProvider],
  );

  const columns = useMemo(
    (): GridColumnDefinition<AccessOrganizationRow>[] => [
      {
        name: "organizationName",
        title: tColumns("organizationName"),
        fields: ["organizationName", "id"],
        initialWidth: 210,
        cell: (item) => <GridCellTitleSubtitle title={item.organizationName} subtitle={item.id} />,
      },
      {
        name: "status",
        title: tColumns("status"),
        initialWidth: 120,
        cell: (item) => (
          <GridCellSimple>
            <Chip label={tStatus(item.status)} color={STATUS_CHIP_COLORS[item.status]} />
          </GridCellSimple>
        ),
      },
      {
        name: "billingStatus",
        title: tColumns("billingStatus"),
        initialWidth: 135,
        cell: (item) => (
          <GridCellSimple>
            <Chip
              label={tBilling(item.billingStatus)}
              color={BILLING_CHIP_COLORS[item.billingStatus]}
            />
          </GridCellSimple>
        ),
      },
      {
        name: "engagement",
        title: tColumns("engagement"),
        initialWidth: 140,
        cell: (item) => (
          <GridCellSimple>
            <Chip
              label={tLevels(item.engagement)}
              color={ENGAGEMENT_CHIP_COLORS[item.engagement]}
            />
          </GridCellSimple>
        ),
      },
      {
        name: "lastLogin",
        title: tColumns("lastLogin"),
        initialWidth: 165,
        cell: (item) => <LoginDateCell value={item.lastLogin} />,
      },
      {
        name: "users",
        title: tColumns("users"),
        initialWidth: 95,
        cell: (item) => <GridCellSimple>{String(item.users)}</GridCellSimple>,
      },
      {
        name: "activeUsers",
        title: tColumns("activeUsers"),
        initialWidth: 180,
        cell: (item) => <GridCellSimple>{String(item.activeUsers)}</GridCellSimple>,
      },
      {
        name: "admins",
        title: tColumns("admins"),
        initialWidth: 120,
        cell: (item) => <GridCellSimple>{String(item.admins)}</GridCellSimple>,
      },
      {
        name: "providers",
        title: tColumns("providers"),
        initialWidth: 175,
        cell: (item) => <GridCellSimple>{providerNames(item) || NO_VALUE}</GridCellSimple>,
      },
      {
        name: "dataSources",
        title: tColumns("dataSources"),
        initialWidth: 130,
        cell: (item) => <GridCellSimple>{String(item.dataSources)}</GridCellSimple>,
      },
      {
        name: "operationsExternalId",
        title: tColumns("operationsExternalId"),
        initialWidth: 225,
        cell: (item) => <GridCellSimple>{item.operationsExternalId}</GridCellSimple>,
      },
    ],
    [tColumns, tLevels, tStatus, tBilling, providerNames],
  );

  const fields = useMemo(
    (): GridFieldDefinition[] => [
      { name: "organizationName", title: tColumns("organizationName"), type: "text" },
      { name: "id", title: tColumns("id"), type: "text" },
      {
        name: "status",
        title: tColumns("status"),
        type: "list",
        options: ORGANISATION_STATUSES.map((value) => ({ value, label: tStatus(value) })),
      },
      {
        name: "billingStatus",
        title: tColumns("billingStatus"),
        type: "list",
        options: BILLING_STATUSES.map((value) => ({ value, label: tBilling(value) })),
      },
      {
        name: "engagement",
        title: tColumns("engagement"),
        type: "list",
        options: ENGAGEMENT_LEVELS.map((value) => ({ value, label: tLevels(value) })),
      },
      { name: "lastLogin", title: tColumns("lastLogin"), type: "date" },
      { name: "users", title: tColumns("users"), type: "number" },
      { name: "activeUsers", title: tColumns("activeUsers"), type: "number" },
      { name: "admins", title: tColumns("admins"), type: "number" },
      // A list of providers has no single value to sort or filter by; the sidebar filters them.
      { name: "providers", title: tColumns("providers"), allowedOperations: ["Export"] },
      { name: "dataSources", title: tColumns("dataSources"), type: "number" },
      { name: "operationsExternalId", title: tColumns("operationsExternalId"), type: "text" },
    ],
    [tColumns, tLevels, tStatus, tBilling],
  );

  // The copy says what the chips say, not the keys behind them.
  const texts = useMemo(
    (): CellTexts<AccessOrganizationRow> => ({
      status: (row) => tStatus(row.status),
      billingStatus: (row) => tBilling(row.billingStatus),
      engagement: (row) => tLevels(row.engagement),
      providers: providerNames,
    }),
    [tLevels, tStatus, tBilling, providerNames],
  );
  const { exportConfiguration, result } = useClipboardExport(texts);
  // A read-only list: the default dialog offers to create an item.
  const { noDataConfiguration } = useGridInfoDialogConfiguration();

  const gridProps = useGridInMemory<AccessOrganizationRow>(rows, {
    id: "grid__dashboard-access-organizations",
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
      <Grid<AccessOrganizationRow> {...gridProps} />
    </>
  );
}

import { renderHook, screen } from "@testing-library/react";

import type { GridEvents } from "@swo/design-system/grid";

import type { useGridInfoDialogConfiguration } from "~shared/hooks/useGridInfoDialogConfiguration";
import { columnByName, makeChangeRecord, renderColumnCell } from "~test-utils";

import {
  mockChangeRecordStatus,
  mockGridCellDynamicActions,
  mockUseGridInfoDialogConfiguration,
  mockUseGridInMemory,
} from "./ChangeRecordsGrid.config.spec.mocks";

import { useColumns, useGridConfig } from "./ChangeRecordsGrid.config";

const COLUMN_NAMES = ["recordedAt", "objectType", "objectId", "status", "actions"];

function getColumns() {
  return renderHook(() => useColumns()).result.current;
}

function getLatestGridInMemoryArgs() {
  return mockUseGridInMemory.mock.lastCall!;
}

function getOnEvent(onAction?: Parameters<typeof useGridConfig>[1]) {
  renderHook(() => useGridConfig([], onAction));
  return getLatestGridInMemoryArgs()[1].onEvent!;
}

describe("ChangeRecordsGrid.config", () => {
  beforeEach(() => {
    mockUseGridInfoDialogConfiguration.mockReturnValue({
      noDataConfiguration: {},
    } as ReturnType<typeof useGridInfoDialogConfiguration>);
  });

  describe("useColumns", () => {
    it("returns columns in fixed order", () => {
      expect(getColumns().map((c) => c.name)).toEqual(COLUMN_NAMES);
    });

    it.each(COLUMN_NAMES)("column '%s' exposes no sortable or filterable fields", (name) => {
      expect(columnByName(getColumns(), name).fields).toEqual([]);
    });

    it("renders the record timestamp in the 'recordedAt' column", () => {
      renderColumnCell(
        getColumns(),
        "recordedAt",
        makeChangeRecord({ recorded_at: "2026-01-15T10:00:00Z" }),
      );

      expect(screen.getByTestId("grid-cell-date-time")).toHaveTextContent("2026-01-15T10:00:00Z");
    });

    it.each([
      ["objectType", "Organization"],
      ["objectId", "org-1"],
    ])("renders the record value in the '%s' column", (name, expected) => {
      renderColumnCell(
        getColumns(),
        name,
        makeChangeRecord({ object_type: "Organization", object_id: "org-1" }),
      );

      expect(screen.getByTestId("grid-cell-simple")).toHaveTextContent(expected);
    });

    it("renders the change status chip for the record in the 'status' column", () => {
      const record = makeChangeRecord();

      renderColumnCell(getColumns(), "status", record);

      expect(mockChangeRecordStatus).toHaveBeenCalledWith({ changeRecord: record });
    });

    it("offers a single 'review' row action for the record in the 'actions' column", () => {
      const record = makeChangeRecord();

      renderColumnCell(getColumns(), "actions", record);

      expect(mockGridCellDynamicActions).toHaveBeenCalledWith({
        item: record,
        actions: [{ label: "review", value: "review" }],
      });
    });
  });

  describe("useGridConfig", () => {
    it("builds an in-memory grid over the records with the change-records identity", () => {
      const records = [makeChangeRecord()];

      renderHook(() => useGridConfig(records));

      const [data, config] = getLatestGridInMemoryArgs();
      expect(data).toBe(records);
      expect(config).toEqual(
        expect.objectContaining({
          id: "change-records-list",
          isDefaultView: true,
          noDataConfiguration: expect.any(Object),
        }),
      );
      expect(config.columns).toHaveLength(COLUMN_NAMES.length);
    });

    it("keeps the record order by omitting fields and a default sort", () => {
      renderHook(() => useGridConfig([makeChangeRecord()]));

      const [, config] = getLatestGridInMemoryArgs();
      expect(config.fields).toEqual([]);
      expect(config).not.toHaveProperty("defaultViewConfiguration");
    });

    it("hides the toolbar and footer", () => {
      renderHook(() => useGridConfig([makeChangeRecord()]));

      expect(getLatestGridInMemoryArgs()[1]).toMatchObject({
        isToHideToolbar: true,
        isToHideFooter: true,
      });
    });

    it("returns the in-memory grid props", () => {
      mockUseGridInMemory.mockReturnValue({ id: "grid" });

      const { result } = renderHook(() => useGridConfig([]));

      expect(result.current).toEqual({ id: "grid" });
    });

    it.each([
      [0, 5],
      [4, 5],
      [5, 5],
      [12, 12],
    ])("shows all %s records on a single page of size %s", (count, pageSize) => {
      const records = Array.from({ length: count }, (_, i) =>
        makeChangeRecord({ object_id: `obj-${i}` }),
      );

      renderHook(() => useGridConfig(records));

      expect(getLatestGridInMemoryArgs()[1]).toMatchObject({ paging: { pageSize } });
    });

    it("reports a triggered row action to onAction with the action and record", () => {
      const onAction = jest.fn();
      const record = makeChangeRecord();

      getOnEvent(onAction)({
        type: "RowActionTriggered",
        data: { action: "review", item: record },
      });

      expect(onAction).toHaveBeenCalledWith("review", record);
    });

    it("ignores grid events that are not row actions", () => {
      const onAction = jest.fn();

      getOnEvent(onAction)({ type: "SomethingElse", data: {} } as unknown as GridEvents);

      expect(onAction).not.toHaveBeenCalled();
    });

    it("does not throw when a row action is triggered without an onAction handler", () => {
      const onEvent = getOnEvent();

      expect(() =>
        onEvent({
          type: "RowActionTriggered",
          data: { action: "review", item: makeChangeRecord() },
        }),
      ).not.toThrow();
    });
  });
});

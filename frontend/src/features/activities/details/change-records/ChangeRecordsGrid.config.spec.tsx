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

import { useColumns, useFields, useGridConfig } from "./ChangeRecordsGrid.config";

const COLUMN_FIELDS = [
  ["recordedAt", ["recorded_at"]],
  ["objectType", ["object_type"]],
  ["objectId", ["object_id"]],
  ["status", ["before", "after"]],
  ["actions", []],
] as const;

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
      expect(getColumns().map((c) => c.name)).toEqual(COLUMN_FIELDS.map(([name]) => name));
    });

    it.each(COLUMN_FIELDS)("column '%s' maps to fields %j", (name, expectedFields) => {
      expect(columnByName(getColumns(), name).fields).toEqual(expectedFields);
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

  describe("useFields", () => {
    it("exposes recorded_at as a date field followed by the object fields", () => {
      const fields = renderHook(() => useFields()).result.current;

      expect(fields.map(({ name, type }) => [name, type])).toEqual([
        ["recorded_at", "date"],
        ["object_type", undefined],
        ["object_id", undefined],
      ]);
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
          defaultViewConfiguration: { sort: [{ field: "recorded_at", direction: "desc" }] },
          noDataConfiguration: expect.any(Object),
        }),
      );
      expect(config.columns).toHaveLength(COLUMN_FIELDS.length);
    });

    it("returns the in-memory grid props", () => {
      mockUseGridInMemory.mockReturnValue({ id: "grid" });

      const { result } = renderHook(() => useGridConfig([]));

      expect(result.current).toEqual({ id: "grid" });
    });

    it.each([
      [0, true],
      [10, true],
      [11, false],
    ])(
      "hides the footer for %s records only when they fit on one page",
      (count, isToHideFooter) => {
        const records = Array.from({ length: count }, (_, i) =>
          makeChangeRecord({ object_id: `obj-${i}` }),
        );

        renderHook(() => useGridConfig(records));

        expect(getLatestGridInMemoryArgs()[1]).toMatchObject({ isToHideFooter });
      },
    );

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

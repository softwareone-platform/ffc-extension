import { renderHook, screen } from "@testing-library/react";

import type { GridFieldDefinition } from "@swo/design-system/grid";

import type { ActivityLogRead } from "~api/ffc-api-model";
import type { useGridInfoDialogConfiguration } from "~shared/hooks/useGridInfoDialogConfiguration";
import { mapAxiosResponseDataList } from "~shared/utils/mapAxiosResponseDataList";
import { columnByName, makeActivity, renderColumnCell } from "~test-utils";

import {
  mockListActivities,
  mockStatus,
  mockUseGridAsync,
  mockUseGridInfoDialogConfiguration,
  mockUseReactQueryRqlGrid,
} from "./ActivitiesGrid.config.spec.mocks";

import {
  useAsyncOptions,
  useColumns,
  useFields,
  useGridConfig,
  useViews,
} from "./ActivitiesGrid.config";

const COLUMN_FIELDS = [
  ["id", ["id"]],
  ["recordedAt", ["events.recorded.at"]],
  ["actor", ["events.recorded.by.name", "events.recorded.by.id", "events.recorded.by.type"]],
  ["actionName", ["action"]],
  ["message", ["message"]],
  ["status", ["status"]],
] as const;

type Actor = ActivityLogRead["events"]["recorded"]["by"];

function getColumns() {
  return renderHook(() => useColumns()).result.current;
}

function getFields() {
  return renderHook(() => useFields()).result.current;
}

function getViews() {
  return renderHook(() => useViews()).result.current;
}

function makeActivityRecordedBy(by: Actor) {
  return makeActivity({ events: { recorded: { at: "2026-01-15T10:00:00Z", by } } });
}

function getLatestOptionsFactory() {
  return mockUseReactQueryRqlGrid.mock.lastCall![1];
}

describe("ActivitiesGrid.config", () => {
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

    it("links the 'id' column to the activity details", () => {
      renderColumnCell(getColumns(), "id", makeActivity({ id: "act-1" }));

      expect(screen.getByRole("link", { name: "act-1" })).toHaveAttribute("href", "act-1");
    });

    it("renders the recorded date in the 'recordedAt' column", () => {
      renderColumnCell(getColumns(), "recordedAt", makeActivityRecordedBy(null));

      expect(screen.getByTestId("grid-cell-date")).toHaveTextContent("2026-01-15T10:00:00Z");
    });

    it("renders the actor name, id and avatar in the 'actor' column", () => {
      renderColumnCell(
        getColumns(),
        "actor",
        makeActivityRecordedBy({ id: "usr-1", type: "user", name: "Jane Doe" }),
      );

      expect(screen.getByTestId("primary-content")).toHaveTextContent("Jane Doe");
      expect(screen.getByTestId("secondary-content")).toHaveTextContent("usr-1");
      expect(screen.getByTestId("avatar")).toHaveTextContent("usr-1");
    });

    it.each([
      ["no actor", null],
      ["an actor without id", { id: "", type: "system", name: "Cron" } as Actor],
    ])("renders NO_VALUE in the 'actor' column for %s", (_, by) => {
      renderColumnCell(getColumns(), "actor", makeActivityRecordedBy(by));

      expect(screen.queryByTestId("entity-reference")).not.toBeInTheDocument();
      expect(screen.getByText("—")).toBeInTheDocument();
    });

    it.each([
      ["actionName", "create_organization"],
      ["message", "Organization created"],
    ])("renders the activity value in the '%s' column", (name, expected) => {
      renderColumnCell(
        getColumns(),
        name,
        makeActivity({ action: "create_organization", message: "Organization created" }),
      );

      expect(screen.getByTestId("grid-cell-simple")).toHaveTextContent(expected);
    });

    it("renders the status chip in the 'status' column", () => {
      renderColumnCell(getColumns(), "status", makeActivity({ status: "abandoned" }));

      expect(mockStatus).toHaveBeenCalledWith({ status: "abandoned" });
    });
  });

  describe("useFields", () => {
    it.each([
      ["events.recorded.by.type", ["user", "system", "app"]],
      ["status", ["in_progress", "completed", "abandoned"]],
    ])("exposes '%s' as a list field with options %j", (name, values) => {
      const field = getFields().find((f) => f.name === name) as GridFieldDefinition;

      expect(field).toMatchObject({ type: "list" });
      expect(field.options!.map((o) => o.value)).toEqual(values);
    });

    it("marks the recorded date as a date field", () => {
      expect(getFields().find((f) => f.name === "events.recorded.at")).toMatchObject({
        type: "date",
      });
    });
  });

  describe("useViews", () => {
    it("returns a single recentLogs view", () => {
      expect(getViews().map((v) => v.name)).toEqual(["recentLogs"]);
    });

    it("sorts the recentLogs view by most recently recorded activity without filters", () => {
      expect(getViews()[0].configuration).toEqual({
        filters: null,
        sort: [{ field: "events.recorded.at", direction: "desc" }],
      });
    });
  });

  describe("useAsyncOptions", () => {
    it("initializes useReactQueryRqlGrid with the ActivitiesList base query key", () => {
      renderHook(() => useAsyncOptions());

      expect(mockUseReactQueryRqlGrid).toHaveBeenCalledWith(
        ["ActivitiesList"],
        expect.any(Function),
      );
    });

    it("builds query options that list activities with the grid query", () => {
      renderHook(() => useAsyncOptions());
      const query = { toString: () => "rql-string" };

      const options = getLatestOptionsFactory()(query);
      options.queryFn();

      expect(options.queryKey).toEqual([["ActivitiesList"], "rql-string"]);
      expect(options.select).toBe(mapAxiosResponseDataList);
      expect(mockListActivities).toHaveBeenCalledWith(query);
    });
  });

  describe("useGridConfig", () => {
    const silentRefresh = jest.fn();
    const refresh = jest.fn();

    beforeEach(() => {
      mockUseReactQueryRqlGrid.mockReturnValue({ silentRefresh, refresh });
    });

    it("wires the activities identity, columns, views and async options into useGridAsync", () => {
      mockUseGridAsync.mockReturnValue({});

      renderHook(() => useGridConfig());

      const config = mockUseGridAsync.mock.lastCall![0];
      expect(config).toEqual(
        expect.objectContaining({
          id: "activities-list",
          isDefaultView: false,
          selectedView: "recentLogs",
          silentRefresh,
          noDataConfiguration: expect.any(Object),
        }),
      );
      expect(config.columns).toHaveLength(COLUMN_FIELDS.length);
      expect(config.views!.map((v) => v.name)).toEqual(["recentLogs"]);
    });

    it("selects a view that exists in the views list", () => {
      mockUseGridAsync.mockReturnValue({});

      renderHook(() => useGridConfig());

      const config = mockUseGridAsync.mock.lastCall![0];
      expect(config.views!.map((v) => v.name)).toContain(config.selectedView);
    });

    it("exposes refresh and silentRefresh alongside the useGridAsync result", () => {
      mockUseGridAsync.mockReturnValue({ extra: 1 });

      const { result } = renderHook(() => useGridConfig());

      expect(result.current).toMatchObject({ refresh, silentRefresh, extra: 1 });
    });
  });
});

import { act, render } from "@testing-library/react";

import type { ActivityLogDetailRead } from "~api/ffc-api-model";
import { makeActivity, makeChangeRecord } from "~test-utils";

import {
  mockChangeRecordModal,
  mockGridProps,
  mockUseGridConfig,
} from "./ChangeRecordsGrid.spec.mocks";

import { ChangeRecordsGrid } from "./ChangeRecordsGrid";
import type { useGridConfig } from "./ChangeRecordsGrid.config";

function primeConfig() {
  mockUseGridConfig.mockReturnValue({ id: "grid-props" } as unknown as ReturnType<
    typeof useGridConfig
  >);
}

function renderGrid(activity: ActivityLogDetailRead) {
  render(<ChangeRecordsGrid activity={activity} />);
}

function getOnAction() {
  return mockUseGridConfig.mock.lastCall![1]!;
}

function lastModalProps() {
  return mockChangeRecordModal.mock.lastCall![0];
}

describe("ChangeRecordsGrid", () => {
  beforeEach(() => {
    primeConfig();
  });

  it("feeds the activity's change records into the grid", () => {
    const changes = [makeChangeRecord({ object_id: "org-1" })];

    renderGrid(makeActivity({ changes }));

    expect(mockUseGridConfig).toHaveBeenCalledWith(changes, expect.any(Function));
    expect(mockGridProps).toHaveBeenCalledWith(expect.objectContaining({ id: "grid-props" }));
  });

  it("feeds the change records into the grid from oldest to newest", () => {
    const newest = makeChangeRecord({ recorded_at: "2026-03-01T10:00:00Z" });
    const oldest = makeChangeRecord({ recorded_at: "2026-01-01T10:00:00Z" });

    renderGrid(makeActivity({ changes: [newest, oldest] }));

    expect(mockUseGridConfig).toHaveBeenCalledWith([oldest, newest], expect.any(Function));
  });

  it("feeds an empty list into the grid when the activity has no changes", () => {
    renderGrid(makeActivity({ changes: undefined }));

    expect(mockUseGridConfig).toHaveBeenCalledWith([], expect.any(Function));
  });

  it("feeds an empty list into the grid while the activity is loading", () => {
    renderGrid(undefined as unknown as ActivityLogDetailRead);

    expect(mockUseGridConfig).toHaveBeenCalledWith([], expect.any(Function));
  });

  it("keeps the change record modal closed until a record is reviewed", () => {
    renderGrid(makeActivity());

    expect(lastModalProps()).toMatchObject({ isOpen: false, changeRecord: null });
  });

  it("opens the change record modal with the record when 'review' fires", () => {
    const record = makeChangeRecord({ object_id: "org-9" });
    renderGrid(makeActivity());

    act(() => getOnAction()("review", record));

    expect(lastModalProps()).toMatchObject({ isOpen: true, changeRecord: record });
  });

  it("closes the change record modal when it requests close", () => {
    renderGrid(makeActivity());
    act(() => getOnAction()("review", makeChangeRecord()));

    act(() => lastModalProps().onClose());

    expect(lastModalProps()).toMatchObject({ isOpen: false, changeRecord: null });
  });
});

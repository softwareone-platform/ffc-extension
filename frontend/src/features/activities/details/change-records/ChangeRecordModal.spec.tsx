import type { ComponentProps } from "react";

import { render, screen } from "@testing-library/react";

import type { DiffViewer } from "~activities/components/DiffViewer";
import type { EntityProperties } from "~shared/components/properties/EntityProperties";
import { makeChangeRecord, triggerModalCancel, triggerModalSubmit } from "~test-utils";
import { mockDesignSystemText } from "~test-utils/mocks/designSystemText";
import { mockModal, mockSharedModal } from "~test-utils/mocks/modal";

import { ChangeRecordModal } from "./ChangeRecordModal";

type MockEntityPropertiesProps = ComponentProps<typeof EntityProperties>;
type MockDiffViewerProps = ComponentProps<typeof DiffViewer>;

const mockEntityProperties = jest.fn() as jest.MockedFunction<
  (props: MockEntityPropertiesProps) => void
>;
const mockDiffViewer = jest.fn() as jest.MockedFunction<(props: MockDiffViewerProps) => void>;

jest.mock("~shared/components/modal/Modal", () => mockSharedModal);
jest.mock("@swo/design-system/text", () => mockDesignSystemText);

jest.mock("~shared/components/properties/EntityProperties", () => ({
  EntityProperties: (props: MockEntityPropertiesProps) => {
    mockEntityProperties(props);
    return <div data-testid="entity-properties" />;
  },
}));

jest.mock("~features/activities/components/DiffViewer", () => ({
  DiffViewer: (props: MockDiffViewerProps) => {
    mockDiffViewer(props);
    return <div data-testid="diff-viewer" />;
  },
}));

jest.mock("~features/activities/components/ChangeRecordStatus", () => ({
  ChangeRecordStatus: () => <span data-testid="change-record-status" />,
}));

function renderModal(props: Partial<ComponentProps<typeof ChangeRecordModal>> = {}) {
  const onClose = jest.fn();
  render(
    <ChangeRecordModal
      isOpen={true}
      onClose={onClose}
      changeRecord={makeChangeRecord()}
      {...props}
    />,
  );
  return { onClose };
}

describe("ChangeRecordModal", () => {
  it.each([true, false])("reflects isOpen=%s in the modal", (isOpen) => {
    renderModal({ isOpen });

    expect(mockModal.mock.lastCall![0].isOpen).toBe(isOpen);
  });

  it("closes without a result when cancelled", () => {
    const { onClose } = renderModal();

    triggerModalCancel(mockModal);

    expect(onClose).toHaveBeenCalledWith();
  });

  it("closes without a result when submitted", async () => {
    const { onClose } = renderModal();

    await triggerModalSubmit(mockModal);

    expect(onClose).toHaveBeenCalledWith();
  });

  it("renders no details when no change record is selected", () => {
    renderModal({ changeRecord: null });

    expect(screen.queryByTestId("entity-properties")).not.toBeInTheDocument();
    expect(screen.queryByTestId("diff-viewer")).not.toBeInTheDocument();
  });

  it("lists the change record properties", () => {
    renderModal({
      changeRecord: makeChangeRecord({
        object_type: "Organization",
        object_id: "org-1",
        recorded_at: "2026-01-15T10:00:00Z",
      }),
    });

    const { properties } = mockEntityProperties.mock.lastCall![0];
    expect(properties.map(({ label, value, type }) => [label, type, value])).toEqual([
      ["object_type", "string", "Organization"],
      ["object_id", "string", "org-1"],
      ["recorded_at", "datetime", "2026-01-15T10:00:00Z"],
      ["status", "raw", expect.anything()],
    ]);
  });

  it("compares the before and after snapshots", () => {
    const before = { name: "Before" };
    const after = { name: "After" };

    renderModal({ changeRecord: makeChangeRecord({ before, after }) });

    expect(mockDiffViewer).toHaveBeenCalledWith({ left: before, right: after });
  });

  it("compares against an empty object when a snapshot is missing", () => {
    const after = { name: "Created" };

    renderModal({ changeRecord: makeChangeRecord({ before: null, after }) });

    expect(mockDiffViewer).toHaveBeenCalledWith({ left: {}, right: after });
  });
});

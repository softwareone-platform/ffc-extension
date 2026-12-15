import type { ComponentProps } from "react";

import { render } from "@testing-library/react";

import type { StatusChip } from "@swo/mp-status-chip";

import { makeChangeRecord } from "~test-utils";

import { ChangeRecordStatus } from "./ChangeRecordStatus";

type MockStatusChipProps = ComponentProps<typeof StatusChip>;

const mockStatusChip = jest.fn() as jest.MockedFunction<(props: MockStatusChipProps) => void>;

jest.mock("@swo/mp-status-chip", () => ({
  StatusChip: (props: MockStatusChipProps) => {
    mockStatusChip(props);
    return <span data-testid="status-chip" />;
  },
}));

const BEFORE = { id: "org-1", name: "Before" };
const AFTER = { id: "org-1", name: "After" };

describe("ChangeRecordStatus", () => {
  it.each([
    ["updated", "primary", BEFORE, AFTER],
    ["created", "success", null, AFTER],
    ["deleted", "danger", BEFORE, null],
    ["unknown", "gray", null, null],
  ] as const)("shows a '%s' chip coloured %s", (label, color, before, after) => {
    render(<ChangeRecordStatus changeRecord={makeChangeRecord({ before, after })} />);

    expect(mockStatusChip).toHaveBeenCalledWith({ status: label, color });
  });
});

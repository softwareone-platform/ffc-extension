import type { ComponentProps, ReactNode } from "react";

import { mockDesignSystemGrid } from "~test-utils/mocks/designSystemGrid";

import type { ChangeRecordModal } from "./ChangeRecordModal";
import type { useGridConfig } from "./ChangeRecordsGrid.config";

export { mockGridProps } from "~test-utils/mocks/designSystemGrid";

export type MockChangeRecordModalProps = ComponentProps<typeof ChangeRecordModal>;

export const mockUseGridConfig = jest.fn() as jest.MockedFunction<typeof useGridConfig>;
export const mockChangeRecordModal = jest.fn() as jest.MockedFunction<
  (props: MockChangeRecordModalProps) => void
>;

type CardProps = ComponentProps<typeof import("@swo/design-system/card").Card>;

jest.mock("@swo/design-system/grid", () => mockDesignSystemGrid);

jest.mock("@swo/design-system/card", () => ({
  Card: ({ children }: CardProps) => <div data-testid="card">{children}</div>,
}));

jest.mock("~shared/components/CardSection", () => ({
  CardSection: ({ children }: { children?: ReactNode }) => <section>{children}</section>,
}));

jest.mock("./ChangeRecordsGrid.config", () => ({
  useGridConfig: (...args: Parameters<typeof useGridConfig>) => mockUseGridConfig(...args),
}));

jest.mock("./ChangeRecordModal", () => ({
  ChangeRecordModal: (props: MockChangeRecordModalProps) => {
    mockChangeRecordModal(props);
    return <div data-testid="change-record-modal" />;
  },
}));

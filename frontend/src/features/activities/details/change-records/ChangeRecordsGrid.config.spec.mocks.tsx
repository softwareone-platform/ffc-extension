import type { ComponentProps } from "react";

import type { ChangeRecordStatus } from "~activities/components/ChangeRecordStatus";
import type { ChangeRecordRead } from "~api/ffc-api-model/types.gen";
import type { GridCellDynamicActionsProps } from "~shared/components/grid/GridCellDynamicActions";
import { mockDesignSystemGrid } from "~test-utils/mocks/designSystemGrid";
import {
  mockGridIdentityModule,
  mockGridInfoDialogConfigurationModule,
} from "~test-utils/mocks/gridHooks";

export { mockUseGridInMemory } from "~test-utils/mocks/designSystemGrid";
export { mockUseGridInfoDialogConfiguration } from "~test-utils/mocks/gridHooks";

type MockChangeRecordStatusProps = ComponentProps<typeof ChangeRecordStatus>;
type MockGridCellDynamicActionsProps = GridCellDynamicActionsProps<ChangeRecordRead, string>;

export const mockChangeRecordStatus = jest.fn() as jest.MockedFunction<
  (props: MockChangeRecordStatusProps) => void
>;
export const mockGridCellDynamicActions = jest.fn() as jest.MockedFunction<
  (props: MockGridCellDynamicActionsProps) => void
>;

jest.mock("@swo/design-system/grid", () => mockDesignSystemGrid);

jest.mock("~features/activities/components/ChangeRecordStatus", () => ({
  ChangeRecordStatus: (props: MockChangeRecordStatusProps) => {
    mockChangeRecordStatus(props);
    return <span data-testid="change-record-status" />;
  },
}));

jest.mock("~shared/components/grid/GridCellDynamicActions", () => ({
  GridCellDynamicActions: (props: MockGridCellDynamicActionsProps) => {
    mockGridCellDynamicActions(props);
    return <div data-testid="grid-cell-dynamic-actions" />;
  },
}));

jest.mock(
  "~shared/hooks/useGridInfoDialogConfiguration",
  () => mockGridInfoDialogConfigurationModule,
);
jest.mock("~shared/hooks/useGridIdentity", () => mockGridIdentityModule);

import type { useActivitiesApi } from "~activities/api";
import { mockDesignSystemAvatar } from "~test-utils/mocks/designSystemAvatar";
import { mockDesignSystemGrid } from "~test-utils/mocks/designSystemGrid";
import { mockDesignSystemEntityReference } from "~test-utils/mocks/entityReference";
import { mockEntityStatusChip } from "~test-utils/mocks/entityStatusChip";
import { mockGridCellDate } from "~test-utils/mocks/gridCellDate";
import {
  mockGridIdentityModule,
  mockGridInfoDialogConfigurationModule,
  mockReactQueryRqlGridModule,
} from "~test-utils/mocks/gridHooks";
import { mockReactRouterLink } from "~test-utils/mocks/reactRouterLink";

export { mockUseGridAsync } from "~test-utils/mocks/designSystemGrid";
export { mockStatus } from "~test-utils/mocks/entityStatusChip";
export {
  mockUseGridInfoDialogConfiguration,
  mockUseReactQueryRqlGrid,
} from "~test-utils/mocks/gridHooks";

type ActivitiesApi = ReturnType<typeof useActivitiesApi>;

export const mockListActivities = jest.fn() as jest.MockedFunction<ActivitiesApi["list"]>;

jest.mock("react-router-dom", () => mockReactRouterLink);
jest.mock("@swo/design-system/grid", () => mockDesignSystemGrid);
jest.mock("@swo/design-system/avatar", () => mockDesignSystemAvatar);
jest.mock("@swo/design-system/entity-reference", () => mockDesignSystemEntityReference);
jest.mock("~shared/components/entity-status-chip", () => mockEntityStatusChip);
jest.mock("~shared/components/grid/GridCellDate", () => mockGridCellDate);

jest.mock("../api/useActivitiesApi", () => ({
  useActivitiesApi: () => ({ list: mockListActivities }),
}));

jest.mock("~shared/hooks/useReactQueryRqlGrid", () => mockReactQueryRqlGridModule);
jest.mock(
  "~shared/hooks/useGridInfoDialogConfiguration",
  () => mockGridInfoDialogConfigurationModule,
);
jest.mock("~shared/hooks/useGridIdentity", () => mockGridIdentityModule);

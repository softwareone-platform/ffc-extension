import { mockDesignSystemAvatar } from "~test-utils/mocks/designSystemAvatar";
import { mockDesignSystemNavigation } from "~test-utils/mocks/designSystemNavigation";
import { mockDesignSystemSkeleton } from "~test-utils/mocks/designSystemSkeleton";
import { mockDesignSystemUtils } from "~test-utils/mocks/designSystemUtils";
import { mockEntityReferenceCell } from "~test-utils/mocks/entityReferenceCell";
import { mockFormatDateModule } from "~test-utils/mocks/formatDate";
import { mockFormatTimeModule } from "~test-utils/mocks/formatTime";
import { mockDesignSystemInPageHighlight } from "~test-utils/mocks/inPageHighlight";

jest.mock("@swo/design-system/avatar", () => mockDesignSystemAvatar);
jest.mock("@swo/design-system/entity-reference-cell", () => mockEntityReferenceCell);
jest.mock("@swo/design-system/in-page-highlight", () => mockDesignSystemInPageHighlight);
jest.mock("@swo/design-system/navigation", () => mockDesignSystemNavigation);
jest.mock("@swo/design-system/skeleton", () => mockDesignSystemSkeleton);
jest.mock("@swo/design-system/utils", () => mockDesignSystemUtils);
jest.mock("~shared/hooks/useFormatDate", () => mockFormatDateModule);
jest.mock("~shared/hooks/useFormatTime", () => mockFormatTimeModule);

export const { NO_VALUE } = mockDesignSystemUtils;

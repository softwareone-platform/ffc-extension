import type { ComponentProps } from "react";

import { render, screen } from "@testing-library/react";

import { mockDesignSystemGrid, mockGridProps } from "~test-utils/mocks/designSystemGrid";

import { ActivityGrid } from "./ActivitiesGrid";
import type { useGridConfig } from "./ActivitiesGrid.config";

type CardProps = ComponentProps<typeof import("@swo/design-system/card").Card>;

const mockUseGridConfig = jest.fn() as jest.MockedFunction<typeof useGridConfig>;

jest.mock("@swo/design-system/grid", () => mockDesignSystemGrid);

jest.mock("@swo/design-system/card", () => ({
  Card: ({ children }: CardProps) => <div data-testid="card">{children}</div>,
}));

jest.mock("./ActivitiesGrid.config", () => ({
  useGridConfig: () => mockUseGridConfig(),
}));

describe("ActivityGrid", () => {
  it("renders the grid inside a card with the configured grid props", () => {
    const refresh = jest.fn();
    mockUseGridConfig.mockReturnValue({ refresh } as unknown as ReturnType<typeof useGridConfig>);

    render(<ActivityGrid />);

    expect(screen.getByTestId("card")).toContainElement(screen.getByTestId("grid"));
    expect(mockGridProps).toHaveBeenCalledWith(expect.objectContaining({ refresh }));
  });
});

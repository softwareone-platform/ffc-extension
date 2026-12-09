import type { ComponentProps } from "react";

import type { Card } from "@swo/design-system/card";

type MockCardProps = ComponentProps<typeof Card>;

export const mockDesignSystemCard = {
  Card: ({ children }: MockCardProps) => <div data-testid="card">{children}</div>,
};

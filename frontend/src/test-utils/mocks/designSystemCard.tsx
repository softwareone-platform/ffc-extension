import type { ComponentProps } from "react";

import type { Card } from "@swo/design-system/card";

type MockCardProps = Pick<ComponentProps<typeof Card>, "className" | "children">;

export const mockDesignSystemCard = {
  Card: ({ className, children }: MockCardProps) => (
    <div data-testid="card" className={className}>
      {children}
    </div>
  ),
};

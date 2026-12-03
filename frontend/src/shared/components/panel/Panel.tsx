import { ReactNode } from "react";

import { Card } from "@swo/design-system/card";

export type PanelProps = {
  title: string;
  children: ReactNode;
  className?: string;
  /** Sits at the right end of the title row, e.g. a button to the list behind the panel. */
  action?: ReactNode;
};

export function Panel({ title, children, className, action }: PanelProps) {
  const heading = <h3 className={"ffc-panel__title"}>{title}</h3>;

  return (
    <Card className={`ffc-panel ${className ?? ""}`}>
      {action ? (
        <div className={"ffc-panel__header"}>
          {heading}
          {action}
        </div>
      ) : (
        heading
      )}
      {children}
    </Card>
  );
}

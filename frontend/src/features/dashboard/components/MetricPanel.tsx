import { ReactNode } from "react";

import { KpiTile, KpiTileProps, Panel } from "~shared/components/panel";

type MetricPanelProps = {
  title: string;
  className?: string;
  description?: string;
  kpis?: KpiTileProps[];
  trend?: ReactNode;
  aside?: ReactNode;
  asideLabel?: string;
  action?: ReactNode;
  children?: ReactNode;
};

export function MetricPanel({
  title,
  className,
  description,
  kpis,
  trend,
  aside,
  asideLabel,
  action,
  children,
}: MetricPanelProps) {
  return (
    <Panel title={title} className={className} action={action}>
      {description && <p className={"ffc-panel__description"}>{description}</p>}
      {kpis && (
        <div className={"ffc-kpi-row"}>
          {kpis.map((kpi) => (
            <KpiTile key={kpi.label} {...kpi} />
          ))}
        </div>
      )}
      {/* Without an aside the trend takes the panel's full width. */}
      {aside ? (
        <div className={"ffc-chart-split"}>
          {trend && <div>{trend}</div>}
          <div className={"ffc-chart-split__aside"}>
            {asideLabel && <span className={"ffc-chart-split__aside-label"}>{asideLabel}</span>}
            {aside}
          </div>
        </div>
      ) : (
        trend
      )}
      {children}
    </Panel>
  );
}

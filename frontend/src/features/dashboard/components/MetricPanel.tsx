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
  const tiles = kpis && (
    <div className={"ffc-kpi-row"}>
      {kpis.map((kpi) => (
        <KpiTile key={kpi.label} {...kpi} />
      ))}
    </div>
  );

  return (
    <Panel title={title} className={className} action={action}>
      {description && <p className={"ffc-panel__description"}>{description}</p>}
      {/* An aside runs beside the tiles and the trend; without one they take the full width. */}
      {aside ? (
        <div className={"ffc-chart-split"}>
          {(tiles || trend) && (
            <div>
              {tiles}
              {trend}
            </div>
          )}
          <div className={"ffc-chart-split__aside"}>
            {asideLabel && <span className={"ffc-chart-split__aside-label"}>{asideLabel}</span>}
            {aside}
          </div>
        </div>
      ) : (
        <>
          {tiles}
          {trend}
        </>
      )}
      {children}
    </Panel>
  );
}

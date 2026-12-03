import type { KpiTileProps } from "~shared/components/panel";

export const mockKpiTile = jest.fn() as jest.MockedFunction<(props: KpiTileProps) => void>;

export const mockKpiTileModule = {
  KpiTile: (props: KpiTileProps) => {
    mockKpiTile(props);
    return <div data-testid="kpi-tile">{props.label}</div>;
  },
};

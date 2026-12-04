import { Card } from "@swo/design-system/card";
import { Grid } from "@swo/design-system/grid";

import { ActivityLogRead } from "~api/ffc-api-model/types.gen";
import { useFixedT } from "~shared/hooks/useFixedT";

import { useGridConfig } from "./ActivitiesGrid.config";

export function ActivityGrid() {
  const tProperties = useFixedT("shared:grid:columns");
  const { ...gridProps } = useGridConfig();

  return (
    <Card testId={"ffc-extension__activities-grid"} title={tProperties("activities")}>
      <Grid<ActivityLogRead> {...gridProps}></Grid>
    </Card>
  );
}

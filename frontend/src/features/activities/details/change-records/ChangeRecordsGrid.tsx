import { useCallback } from "react";

import { Card } from "@swo/design-system/card";
import { Grid, GridEvents } from "@swo/design-system/grid";

import { ActivityLogDetailRead, ChangeRecordRead } from "~api/ffc-api-model/types.gen";
import { CardSection } from "~shared/components/CardSection";
import { useDataSortedByDate } from "~shared/hooks/useDataSortedByDate";
import { useFixedT } from "~shared/hooks/useFixedT";
import { useModalToggle } from "~shared/hooks/useModalToggle";

import { ChangeRecordModal } from "./ChangeRecordModal";
import { useGridConfig } from "./ChangeRecordsGrid.config";

const NO_CHANGES: ChangeRecordRead[] = [];
const changeRecordDate = (item: ChangeRecordRead) => item.recorded_at;

export function ChangeRecordsGrid({ activity }: { readonly activity: ActivityLogDetailRead }) {
  const tProperties = useFixedT("shared:grid:columns");
  const tShared = useFixedT("activities:details");
  const { data } = useDataSortedByDate<ChangeRecordRead>({
    data: activity?.changes ?? NO_CHANGES,
    itemDate: changeRecordDate,
  });

  const editChangeRecordModal = useModalToggle<ChangeRecordRead>();
  const { ...gridProps } = useGridConfig(data ?? NO_CHANGES);

  const onEvent = useCallback(
    (event: GridEvents) => {
      if (event.type === "RowActionTriggered") {
        if (event.data.action === "review") {
          editChangeRecordModal.open(event.data.item as ChangeRecordRead);
        }
      }
    },
    [editChangeRecordModal],
  );

  return (
    <>
      <Card
        testId={"ffc-extension__activities__change-records-grid"}
        title={tProperties("changeRecords")}
      >
        <CardSection title={tShared("changeRecords:title")}>
          <Grid<ChangeRecordRead> {...gridProps} onEvent={onEvent}></Grid>
        </CardSection>
      </Card>
      <ChangeRecordModal
        className="change-record-modal"
        changeRecord={editChangeRecordModal.data}
        isOpen={editChangeRecordModal.isOpen}
        onClose={editChangeRecordModal.close}
      />
    </>
  );
}

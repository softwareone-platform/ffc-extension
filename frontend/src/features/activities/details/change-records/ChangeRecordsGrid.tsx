import { Card } from "@swo/design-system/card";
import { Grid } from "@swo/design-system/grid";

import { ActivityLogDetailRead, ChangeRecordRead } from "~api/ffc-api-model/types.gen";
import { ChangeRecordAction } from "~features/activities/api/model";
import { CardSection } from "~shared/components/CardSection";
import { useFixedT } from "~shared/hooks/useFixedT";
import { useModalToggle } from "~shared/hooks/useModalToggle";

import { ChangeRecordModal } from "./ChangeRecordModal";
import { useGridConfig } from "./ChangeRecordsGrid.config";

export function ChangeRecordsGrid({ activity }: { readonly activity: ActivityLogDetailRead }) {
  const tProperties = useFixedT("shared:grid:columns");
  const tShared = useFixedT("activities:details");

  const editChangeRecordModal = useModalToggle<ChangeRecordRead>();
  const { ...gridProps } = useGridConfig(activity?.changes || [], onAction);

  function onAction(action: ChangeRecordAction, item: ChangeRecordRead) {
    if (action === "review") {
      editChangeRecordModal.open(item);
    }
  }

  return (
    <>
      <Card
        testId={"ffc-extension__activities__change-records-grid"}
        title={tProperties("changeRecords")}
      >
        <CardSection title={tShared("changeRecords:title")}>
          <Grid<ChangeRecordRead> {...gridProps}></Grid>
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

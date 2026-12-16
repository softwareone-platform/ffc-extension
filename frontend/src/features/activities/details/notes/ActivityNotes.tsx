import { Card } from "@swo/design-system/card";
import { List, useListInMemory } from "@swo/design-system/list";
import { RegularText } from "@swo/design-system/text";

import { ActivityLogDetailRead, ActivityNoteRead } from "~api/ffc-api-model/types.gen";
import { CardSection } from "~shared/components/CardSection";
import { useDataSortedByDate } from "~shared/hooks/useDataSortedByDate";
import { useFixedT } from "~shared/hooks/useFixedT";

import { useColumns } from "./ActivityNotes.config";
import styles from "./ActivityNotes.module.scss";

const NO_NOTES: ActivityNoteRead[] = [];
const noteDate = (item: ActivityNoteRead) => item.events.recorded.at;

export function ActivityNotes({ activity }: { readonly activity: ActivityLogDetailRead }) {
  const tShared = useFixedT("activities:notes");
  const columns = useColumns();
  const { data: activityNotes } = useDataSortedByDate<ActivityNoteRead>({
    data: activity?.notes ?? NO_NOTES,
    itemDate: noteDate,
  });

  const listProps = useListInMemory<ActivityNoteRead>({
    inputData: activityNotes,
    columns,
  });

  if (activityNotes.length === 0) {
    return <></>;
  }

  return (
    <Card className={styles["activity-notes"]}>
      <CardSection title={tShared("title")}>
        <RegularText color="grey-4" size={1}>
          {tShared("description")}
        </RegularText>
        <List<ActivityNoteRead>
          {...listProps}
          trackBy="message"
          showFilterBar={false}
          showColumnHeader={false}
          selectedRows={[]}
          setSelectedRows={() => {}}
        />
      </CardSection>
    </Card>
  );
}

import { Card } from "@swo/design-system/card";
import { List, useListInMemory } from "@swo/design-system/list";
import { RegularText } from "@swo/design-system/text";

import { ActivityLogDetailRead, ActivityNoteRead } from "~api/ffc-api-model/types.gen";
import { CardSection } from "~shared/components/CardSection";
import { useFixedT } from "~shared/hooks/useFixedT";

import { useColumns } from "./ActivityNotes.config";
import styles from "./ActivityNotes.module.scss";

export function ActivityNotes({ activity }: { readonly activity: ActivityLogDetailRead }) {
  const tShared = useFixedT("activities:notes");
  const columns = useColumns();

  const listProps = useListInMemory<ActivityNoteRead>({
    inputData: activity.notes || [],
    columns,
  });

  if (!activity.notes || activity.notes.length === 0) {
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

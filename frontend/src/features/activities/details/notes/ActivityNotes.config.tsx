import { useMemo } from "react";

import { Avatar } from "@swo/design-system/avatar";
import { EntityReference } from "@swo/design-system/entity-reference";
import { Column } from "@swo/design-system/list";
import { RegularText } from "@swo/design-system/text";
import { NO_VALUE } from "@swo/design-system/utils";

import { ActivityNoteRead } from "~api/ffc-api-model/types.gen";
import { NoteIcon } from "~features/activities/components/NoteIcon";
import { GridCellDate } from "~shared/components/grid/GridCellDate";

import styles from "./ActivityNotes.module.scss";

export function useColumns(): Column<ActivityNoteRead>[] {
  return useMemo(
    () => [
      {
        name: "recorded_at",
        label: "",
        width: 110,
        cell: (row) => <GridCellDate value={row.data.events.recorded.at} />,
      },
      {
        name: "recorded_by",
        label: "",
        width: 150,
        cell: (row) =>
          row.data.events.recorded.by?.id ? (
            <EntityReference
              primaryContent={row.data.events.recorded.by.name}
              secondaryContent={row.data.events.recorded.by.id}
              icon={
                <Avatar text={row.data.events.recorded.by.id} size={32} isToUseJdenticon={true} />
              }
            />
          ) : (
            NO_VALUE
          ),
      },
      {
        name: "message",
        label: "",
        width: 450,
        cell: (row) => (
          <>
            <NoteIcon className={styles["activity-note-icon"]} type={row.data.type} />
            <RegularText color="brand-type">{row.data.message}</RegularText>
          </>
        ),
      },
    ],
    [],
  );
}

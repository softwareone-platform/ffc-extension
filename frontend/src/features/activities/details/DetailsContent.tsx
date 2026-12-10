import { useParams } from "react-router-dom";

import { ActivityLogDetailRead } from "~api/ffc-api-model/types.gen";

import { useActivityDetailsApi } from "../api";
import { ActivityHighlights } from "../components/ActivityHighlights";
import { ChangeRecordsGrid } from "./change-records/ChangeRecordsGrid";
import { ActivityNotes } from "./notes/ActivityNotes";

export function ActivityDetailsContent() {
  const { activityId } = useParams();
  const { data: activity } = useActivityDetailsApi(activityId);

  return (
    <>
      {activity?.id && <ActivityHighlights activity={activity} />}
      {activity?.id && <ActivityNotes activity={activity} />}
      <ChangeRecordsGrid activity={activity as ActivityLogDetailRead} />
    </>
  );
}

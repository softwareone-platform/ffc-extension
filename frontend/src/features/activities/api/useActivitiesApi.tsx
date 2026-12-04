import { useMemo } from "react";

import { ActivityLogRead } from "~api/ffc-api-model";
import { useEntityApi } from "~shared/hooks/useEntityApi";

const rootPath = "/ops/v1/activity-logs";

export function useActivitiesApi() {
  const { list, get } = useEntityApi<ActivityLogRead>(rootPath);

  return useMemo(() => ({ list, get }), [list, get]);
}

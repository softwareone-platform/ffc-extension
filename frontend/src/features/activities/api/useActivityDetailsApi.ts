import { useQuery } from "@tanstack/react-query";

import { useActivitiesApi } from "./useActivitiesApi";

export function useActivityDetailsApi(activityId: string | undefined) {
  const { get } = useActivitiesApi();
  return useQuery({
    queryKey: ["Activities", "Details", activityId] as const,
    queryFn: () => get(activityId!),
    select: (res) => res.data,
    enabled: Boolean(activityId),
  });
}

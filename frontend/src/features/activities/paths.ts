export const PARAMS = {
  activityId: "activityId",
} as const;

export const SEGMENTS = {
  root: "activities",
  idParam: `:${PARAMS.activityId}`,
} as const;

export const PATHS = {
  root: `/${SEGMENTS.root}`,
  detail: (id: string) => `/${SEGMENTS.root}/${id}`,
  detailMatch: `/${SEGMENTS.root}/${SEGMENTS.idParam}/*`,
} as const;

import { UserActivity } from "./api/model";

/**
 * Users by their most recent login, each counted once. The API's login windows overlap, so a
 * chart of parts takes these instead; `inactive` holds the users who never logged in too.
 */
export const LOGIN_RECENCY = ["within30Days", "within90Days", "within180Days", "inactive"] as const;

export type LoginRecency = (typeof LOGIN_RECENCY)[number];

export function loginRecency(activity: UserActivity): Record<LoginRecency, number> {
  return {
    within30Days: activity.last30Days,
    within90Days: activity.last90Days - activity.last30Days,
    within180Days: activity.last180Days - activity.last90Days,
    inactive: activity.users - activity.last180Days,
  };
}

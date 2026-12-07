import {
  AccessMetrics,
  EngagementLevel,
  LOGIN_WINDOWS,
  LoginWindow,
  UserActivity,
} from "../api/model";
import { DashboardFilters } from "../components/DashboardFiltersContext";
import { filterOrganizations, isInRange, MockUser, NOW, zeroes } from "./organizations";

const DAY_MS = 24 * 60 * 60 * 1000;

const WINDOW_DAYS: Record<LoginWindow, number> = {
  last30Days: 30,
  last90Days: 90,
  last180Days: 180,
};

const TOP_ORGANIZATIONS_COUNT = 10;

/** Whether a login falls in the window, counted back from `NOW`. */
const isWithin = (lastLoginAt: string, window: LoginWindow) =>
  (Date.parse(NOW) - Date.parse(lastLoginAt)) / DAY_MS <= WINDOW_DAYS[window];

/** The level a last login gives; no login at all is dormant. */
function engagementOf(lastLoginAt: string | null): EngagementLevel {
  if (lastLoginAt === null) return "dormant";
  if (isWithin(lastLoginAt, "last30Days")) return "engaged";
  return isWithin(lastLoginAt, "last90Days") ? "idle" : "dormant";
}

/** The given users counted, by how recently each logged in. */
function activityOf(users: MockUser[]): UserActivity {
  const activity = { ...zeroes(LOGIN_WINDOWS), never: 0, users: users.length };
  for (const { lastLoginAt } of users) {
    if (lastLoginAt === null) activity.never += 1;
    for (const window of LOGIN_WINDOWS) {
      if (lastLoginAt !== null && isWithin(lastLoginAt, window)) activity[window] += 1;
    }
  }
  return activity;
}

/** The most recent login of the given users. Same-format UTC strings sort as dates. */
function lastLoginOf(users: MockUser[]): string | null {
  return users.reduce<string | null>(
    (latest, { lastLoginAt }) =>
      lastLoginAt !== null && (latest === null || lastLoginAt > latest) ? lastLoginAt : latest,
    null,
  );
}

/**
 * The tab's sidebar offers no Created or Updated range, so none applies here. A pick of users
 * (a type, a last-login range) keeps the organizations that have such a user and counts those
 * users only, their engagement included; the engagement pick then keeps the picked levels.
 */
export function buildAccessMetrics(filters: DashboardFilters): AccessMetrics {
  const { lastLogin: loginRange, userTypes, engagements } = filters;
  const picksUsers = userTypes.length > 0 || Boolean(loginRange);

  const isPicked = (user: MockUser) =>
    (userTypes.length === 0 || userTypes.includes(user.isAdmin ? "admin" : "user")) &&
    (!loginRange || (user.lastLoginAt !== null && isInRange(user.lastLoginAt, loginRange)));

  const kept = filterOrganizations({ ...filters, dates: {} }).flatMap((organization) => {
    const users = organization.users.filter(isPicked);
    const level = engagementOf(lastLoginOf(users));
    const isKept =
      (!picksUsers || users.length > 0) &&
      (engagements.length === 0 || engagements.includes(level));
    return isKept ? [{ organization, users, activity: activityOf(users) }] : [];
  });

  const userActivity = activityOf(kept.flatMap(({ users }) => users));

  return {
    userActivity,
    topOrganizationsByActiveUsers: kept
      .filter(({ activity }) => activity.last30Days > 0)
      .map(({ organization, activity }) => ({
        id: organization.id,
        organizationName: organization.name,
        ...activity,
      }))
      .sort((a, b) => b.last30Days - a.last30Days || b.users - a.users)
      .slice(0, TOP_ORGANIZATIONS_COUNT),
    userRows: kept.flatMap(({ organization, users }) =>
      users.map((user) => ({
        id: user.id,
        name: user.name,
        email: user.email,
        organizationId: organization.id,
        organizationName: organization.name,
        isAdmin: user.isAdmin,
        createdAt: user.createdAt,
        lastLogin: user.lastLoginAt,
      })),
    ),
  };
}

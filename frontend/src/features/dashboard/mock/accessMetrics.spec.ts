import { addDays, startOfDay } from "date-fns";

import { makeDashboardFilters } from "~test-utils";

import { AccessUserRow, LOGIN_WINDOWS, LoginWindow } from "../api/model";
import { DashboardFilters } from "../components/DashboardFiltersContext";
import { buildAccessMetrics } from "./accessMetrics";
import { filterOrganizations, NOW } from "./organizations";

const NOTHING = makeDashboardFilters();
const YEAR_2026 = { from: new Date(2026, 0, 1), to: new Date(2026, 11, 31) };
const LONG_AGO = { from: new Date(2001, 0, 1), to: new Date(2001, 0, 31) };
const NOVEMBER = { from: new Date(2026, 10, 1), to: new Date(2026, 10, 30) };

// The picks the tab shares with the others: its counts must agree with theirs under each.
const SHARED_PICKS: [string, DashboardFilters][] = [
  ["nothing picked", NOTHING],
  ["two statuses", { ...NOTHING, statuses: ["active", "terminated"] }],
  ["one billing status", { ...NOTHING, billingStatuses: ["paid"] }],
  ["two providers", { ...NOTHING, providers: ["aws", "gcp"] }],
  ["a status that leaves no users", { ...NOTHING, statuses: ["deleted"] }],
];

// The tab's own picks, alone and together with a shared one.
const OWN_PICKS: [string, DashboardFilters][] = [
  ["one engagement level", { ...NOTHING, engagements: ["idle"] }],
  ["one user type", { ...NOTHING, userTypes: ["user"] }],
  ["a last-login range", { ...NOTHING, lastLogin: NOVEMBER }],
  [
    "a pick of every filter",
    {
      ...NOTHING,
      statuses: ["active"],
      providers: ["azure"],
      lastLogin: YEAR_2026,
      engagements: ["engaged", "idle"],
      userTypes: ["admin"],
    },
  ],
  ["a last-login range nobody logged in during", { ...NOTHING, lastLogin: LONG_AGO }],
];

const DAYS = { last30Days: 30, last90Days: 90, last180Days: 180 } as const;

const daysSince = (at: string) => (Date.parse(NOW) - Date.parse(at)) / (24 * 60 * 60 * 1000);

const activeIn = (rows: AccessUserRow[], window: LoginWindow) =>
  rows.filter((row) => row.lastLogin !== null && daysSince(row.lastLogin) <= DAYS[window]).length;

/** The listed users of each organization, by its id. */
function byOrganization(rows: AccessUserRow[]) {
  const groups = new Map<string, AccessUserRow[]>();
  for (const row of rows) {
    groups.set(row.organizationId, [...(groups.get(row.organizationId) ?? []), row]);
  }
  return groups;
}

const isIn = (at: string, { from, to }: { from: Date; to: Date }) =>
  new Date(at) >= startOfDay(from) && new Date(at) < startOfDay(addDays(to, 1));

describe.each([...SHARED_PICKS, ...OWN_PICKS])("the Users metrics with %s", (_name, filters) => {
  const access = buildAccessMetrics(filters);
  const listed = byOrganization(access.userRows);

  it("counts every listed user, and apart those who never logged in", () => {
    expect(access.userActivity.users).toBe(access.userRows.length);
    expect(access.userActivity.never).toBe(
      access.userRows.filter((row) => row.lastLogin === null).length,
    );
  });

  it.each(LOGIN_WINDOWS)("counts the listed users who logged in within %s", (window) => {
    expect(access.userActivity[window]).toBe(activeIn(access.userRows, window));
  });

  it("ranks the ten organizations with the most active users, none without one", () => {
    const mostActive = [...listed.values()]
      .map((rows) => activeIn(rows, "last30Days"))
      .filter((count) => count > 0)
      .sort((a, b) => b - a)
      .slice(0, 10);

    expect(access.topOrganizationsByActiveUsers.map((row) => row.last30Days)).toEqual(mostActive);
  });

  it("counts for a ranked organization the users the list holds for it", () => {
    const counted = access.topOrganizationsByActiveUsers.map(
      ({ organizationName: _name, ...counts }) => counts,
    );

    expect(counted).toEqual(
      access.topOrganizationsByActiveUsers.map(({ id }) => ({
        id,
        users: listed.get(id)?.length,
        never: (listed.get(id) ?? []).filter((row) => row.lastLogin === null).length,
        last30Days: activeIn(listed.get(id) ?? [], "last30Days"),
        last90Days: activeIn(listed.get(id) ?? [], "last90Days"),
        last180Days: activeIn(listed.get(id) ?? [], "last180Days"),
      })),
    );
  });
});

describe.each(SHARED_PICKS)("the Users metrics with %s", (_name, filters) => {
  it("lists the users of the organizations the other views count", () => {
    const withUsers = filterOrganizations(filters)
      .filter(({ users }) => users.length > 0)
      .map(({ id }) => id);

    expect([...byOrganization(buildAccessMetrics(filters).userRows).keys()]).toEqual(withUsers);
  });
});

describe("the Users metrics reacting to a pick", () => {
  const everything = buildAccessMetrics(NOTHING);
  const everyone = byOrganization(everything.userRows);

  it("takes no notice of a Created or Updated range, which its sidebar does not offer", () => {
    expect(
      buildAccessMetrics({ ...NOTHING, dates: { created: LONG_AGO, updated: LONG_AGO } }),
    ).toEqual(everything);
  });

  it("lists users only for the organizations the picks leave", () => {
    const filters: DashboardFilters = { ...NOTHING, statuses: ["terminated"] };
    const kept = new Set(filterOrganizations(filters).map(({ id }) => id));
    const { userRows } = buildAccessMetrics(filters);

    expect(userRows.length).toBeGreaterThan(0);
    expect(userRows.filter((row) => !kept.has(row.organizationId))).toEqual([]);
  });

  it("leaves out the organizations with a user active in 30 days when engaged is not picked", () => {
    const { userRows, topOrganizationsByActiveUsers } = buildAccessMetrics({
      ...NOTHING,
      engagements: ["idle", "dormant"],
    });

    expect(userRows).toEqual(
      everything.userRows.filter(
        (row) => activeIn(everyone.get(row.organizationId) ?? [], "last30Days") === 0,
      ),
    );
    expect(userRows.length).toBeGreaterThan(0);
    expect(topOrganizationsByActiveUsers).toEqual([]);
  });

  it("calls an organization dormant when nobody has logged in for 90 days", () => {
    const { userRows } = buildAccessMetrics({ ...NOTHING, engagements: ["dormant"] });

    expect(userRows).toEqual(
      everything.userRows.filter(
        (row) => activeIn(everyone.get(row.organizationId) ?? [], "last90Days") === 0,
      ),
    );
    expect(userRows.length).toBeGreaterThan(0);
  });

  it("lists and counts only the users of a picked type", () => {
    const { userRows, userActivity } = buildAccessMetrics({ ...NOTHING, userTypes: ["admin"] });

    expect(userRows).toEqual(everything.userRows.filter((row) => row.isAdmin));
    expect(userActivity.users).toBe(userRows.length);
  });

  it("lists the users whose last login falls in the picked range, both end days included", () => {
    const { userRows } = buildAccessMetrics({ ...NOTHING, lastLogin: NOVEMBER });

    expect(userRows).toEqual(
      everything.userRows.filter((row) => row.lastLogin !== null && isIn(row.lastLogin, NOVEMBER)),
    );
    expect(userRows.length).toBeGreaterThan(0);
  });

  it("filters nothing by a last login ticked without a range", () => {
    expect(buildAccessMetrics({ ...NOTHING, lastLogin: null })).toEqual(everything);
  });

  it("lists nothing when no user matches", () => {
    const access = buildAccessMetrics({ ...NOTHING, lastLogin: LONG_AGO });

    expect(access.userRows).toEqual([]);
    expect(access.topOrganizationsByActiveUsers).toEqual([]);
    expect(access.userActivity).toEqual({
      last30Days: 0,
      last90Days: 0,
      last180Days: 0,
      never: 0,
      users: 0,
    });
  });
});

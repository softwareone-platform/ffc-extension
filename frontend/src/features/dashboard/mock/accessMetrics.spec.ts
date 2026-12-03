import { addDays, startOfDay } from "date-fns";

import { makeDashboardFilters } from "~test-utils";

import { BILLING_STATUSES, CLOUD_PROVIDERS, ENGAGEMENT_LEVELS } from "../api/model";
import { DashboardFilters } from "../components/DashboardFiltersContext";
import { buildAccessMetrics } from "./accessMetrics";
import { buildAdoptionMetrics } from "./adoptionMetrics";
import { filterOrganizations } from "./organizations";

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

const total = (values: number[]) => values.reduce((sum, value) => sum + value, 0);

const isIn = (at: string, { from, to }: { from: Date; to: Date }) =>
  new Date(at) >= startOfDay(from) && new Date(at) < startOfDay(addDays(to, 1));

describe.each([...SHARED_PICKS, ...OWN_PICKS])(
  "the Users & Access metrics with %s",
  (_name, filters) => {
    const access = buildAccessMetrics(filters);

    it("lists every user its organization rows count", () => {
      expect(total(access.organizationRows.map((row) => row.users))).toBe(access.userRows.length);
    });

    it("calls an organization engaged exactly when one of its counted users is active", () => {
      const disagreeing = access.organizationRows.filter(
        (row) => (row.engagement === "engaged") !== row.activeUsers > 0,
      );

      expect(disagreeing).toEqual([]);
    });

    it("splits the organizations into the engagement levels of their rows", () => {
      const byLevel = ENGAGEMENT_LEVELS.map((level) =>
        total(Object.values(access.engagement[level])),
      );

      expect(byLevel).toEqual(
        ENGAGEMENT_LEVELS.map(
          (level) => access.organizationRows.filter((row) => row.engagement === level).length,
        ),
      );
    });

    it("counts every organization once, under the set of hyperscalers its row names", () => {
      const { combinations } = access.hyperscalers;

      expect(total(combinations.map(({ organizations }) => organizations))).toBe(
        access.organizationRows.length,
      );
      expect(combinations.map(({ organizations }) => organizations)).toEqual(
        combinations.map(
          ({ providers }) =>
            access.organizationRows.filter((row) => row.providers.join() === providers.join())
              .length,
        ),
      );
    });

    it("lists only the sets of hyperscalers some organization is on, largest first", () => {
      const counts = access.hyperscalers.combinations.map(({ organizations }) => organizations);

      expect(counts.filter((count) => count === 0)).toEqual([]);
      expect(counts).toEqual([...counts].sort((a, b) => b - a));
    });

    it("counts an organization under every hyperscaler its row names", () => {
      const { organizations: onProvider } = access.hyperscalers;

      expect(CLOUD_PROVIDERS.map((provider) => onProvider[provider])).toEqual(
        CLOUD_PROVIDERS.map(
          (provider) =>
            access.organizationRows.filter((row) => row.providers.includes(provider)).length,
        ),
      );
    });
  },
);

describe.each(SHARED_PICKS)("the Users & Access metrics with %s", (_name, filters) => {
  const organizations = filterOrganizations(filters);
  const access = buildAccessMetrics(filters);
  const adoption = buildAdoptionMetrics(filters);

  it("counts the organizations the other tabs count", () => {
    expect(access.organizationRows.map((row) => row.id)).toEqual(organizations.map(({ id }) => id));
  });

  it("splits the plans as the Adoption tab does", () => {
    const byPlan = BILLING_STATUSES.map((plan) =>
      total(ENGAGEMENT_LEVELS.map((level) => access.engagement[level][plan])),
    );

    expect(byPlan).toEqual([adoption.trialVsPaid.paid, adoption.trialVsPaid.trial]);
  });

  it("counts the datasources the Adoption tab counts", () => {
    const onNone = access.hyperscalers.combinations.find(({ providers }) => providers.length === 0);

    expect(onNone?.organizations ?? 0).toBe(adoption.datasources.orgsWithoutDatasources);
    expect(total(access.organizationRows.map((row) => row.dataSources))).toBe(
      adoption.datasources.datasourceCount,
    );
  });
});

describe("the Users & Access metrics reacting to a pick", () => {
  const everything = buildAccessMetrics(NOTHING);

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

  it("names only the picked hyperscalers on an organization that uses more", () => {
    const { organizationRows, hyperscalers } = buildAccessMetrics({
      ...NOTHING,
      providers: ["azure"],
    });

    expect(new Set(organizationRows.flatMap((row) => row.providers))).toEqual(new Set(["azure"]));
    expect(hyperscalers.organizations).toMatchObject({ aws: 0, gcp: 0 });
    expect(hyperscalers.combinations).toEqual([
      { providers: ["azure"], organizations: organizationRows.length },
    ]);
  });

  it("calls an organization dormant when nobody has logged in", () => {
    const neverUsed = everything.organizationRows.filter((row) => row.lastLogin === null);

    expect(neverUsed.length).toBeGreaterThan(0);
    expect(new Set(neverUsed.map((row) => row.engagement))).toEqual(new Set(["dormant"]));
  });

  it("keeps the organizations on a picked engagement level, as counted with no pick", () => {
    const { organizationRows, engagement } = buildAccessMetrics({
      ...NOTHING,
      engagements: ["idle", "dormant"],
    });

    expect(organizationRows.map((row) => row.id)).toEqual(
      everything.organizationRows
        .filter((row) => row.engagement !== "engaged")
        .map((row) => row.id),
    );
    expect(engagement).toEqual({
      ...everything.engagement,
      engaged: { paid: 0, trial: 0 },
    });
  });

  it("lists and counts only the users of a picked type", () => {
    const { organizationRows, userRows } = buildAccessMetrics({ ...NOTHING, userTypes: ["admin"] });

    expect(userRows).toEqual(everything.userRows.filter((row) => row.isAdmin));
    expect(organizationRows.filter((row) => row.users !== row.admins)).toEqual([]);
  });

  it("drops an organization that has no user of the picked type", () => {
    const { organizationRows } = buildAccessMetrics({ ...NOTHING, userTypes: ["user"] });

    expect(organizationRows.map((row) => row.id)).toEqual(
      everything.organizationRows.filter((row) => row.users > row.admins).map((row) => row.id),
    );
    expect(organizationRows.length).toBeGreaterThan(0);
  });

  it("lists the users whose last login falls in the picked range, both end days included", () => {
    const { organizationRows, userRows } = buildAccessMetrics({ ...NOTHING, lastLogin: NOVEMBER });

    expect(userRows).toEqual(
      everything.userRows.filter((row) => row.lastLogin !== null && isIn(row.lastLogin, NOVEMBER)),
    );
    expect(userRows.length).toBeGreaterThan(0);
    expect(
      organizationRows.filter((row) => row.lastLogin === null || !isIn(row.lastLogin, NOVEMBER)),
    ).toEqual([]);
  });

  it("filters nothing by a last login ticked without a range", () => {
    expect(buildAccessMetrics({ ...NOTHING, lastLogin: null })).toEqual(everything);
  });

  it("lists nothing when no user matches", () => {
    const access = buildAccessMetrics({ ...NOTHING, lastLogin: LONG_AGO });

    expect(access.organizationRows).toEqual([]);
    expect(access.userRows).toEqual([]);
    expect(access.hyperscalers.combinations).toEqual([]);
  });
});

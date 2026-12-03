import { addDays } from "date-fns";

import { makeDashboardFilters } from "~test-utils";

import { DashboardFilters } from "../components/DashboardFiltersContext";
import {
  billingStatusAt,
  filterOrganizations,
  maturityLevelAt,
  MockOrganization,
  MONTHS,
  NOW,
  ORGANIZATIONS,
  statusAt,
} from "./organizations";

const NOTHING = makeDashboardFilters();

const idsOf = (organizations: MockOrganization[]) => organizations.map(({ id }) => id);

/** A range of the one local day the timestamp falls on. */
const dayOf = (at: string) => ({ from: new Date(at), to: new Date(at) });

const OLDEST = ORGANIZATIONS.reduce((a, b) => (a.createdAt < b.createdAt ? a : b));
const LAST_UPDATED = ORGANIZATIONS.reduce((a, b) => (a.updatedAt > b.updatedAt ? a : b));

describe("the organizations the dashboard mock counts", () => {
  it("gives every organization its own id", () => {
    expect(new Set(idsOf(ORGANIZATIONS)).size).toBe(ORGANIZATIONS.length);
  });

  it("holds twelve months of spend", () => {
    expect(MONTHS).toHaveLength(12);
  });

  it("stores the status the terminated and deleted dates give", () => {
    const drifted = ORGANIZATIONS.filter(
      (organization) => statusAt(organization, NOW) !== organization.status,
    );

    expect(idsOf(drifted)).toEqual([]);
  });

  it("stores the billing status the paid date gives", () => {
    const drifted = ORGANIZATIONS.filter(
      (organization) => billingStatusAt(organization, NOW) !== organization.billingStatus,
    );

    expect(idsOf(drifted)).toEqual([]);
  });

  it("reaches each maturity milestone only after the one before it", () => {
    const outOfOrder = ORGANIZATIONS.filter((organization) => {
      const firstConnection = organization.datasources
        .map((source) => source.connectedAt)
        .sort()[0];
      const milestones = [
        firstConnection ?? null,
        organization.dataAvailableAt,
        organization.usageStartedAt,
        organization.recommendationsAt,
        organization.operationalizedAt,
      ];
      return milestones.some(
        (at, index) => at !== null && index > 0 && !((milestones[index - 1] ?? "~") < at),
      );
    });

    expect(idsOf(outOfOrder)).toEqual([]);
  });

  // A later event would be missing from the last month of every trend, and its tail would
  // no longer equal the tile above it.
  it("has no event after the last month the trends show", () => {
    const late = ORGANIZATIONS.filter((organization) =>
      [
        organization.createdAt,
        organization.terminatedAt,
        organization.deletedAt,
        organization.paidAt,
        organization.operationalizedAt,
        ...organization.datasources.map((source) => source.connectedAt),
        ...organization.users.flatMap((user) => [user.createdAt, user.lastLoginAt]),
      ].some((at) => at !== null && at >= NOW),
    );

    expect(idsOf(late)).toEqual([]);
  });

  it("gives every organization its own agreement and every user their own id", () => {
    const agreements = ORGANIZATIONS.map(({ operationsExternalId }) => operationsExternalId);
    const userIds = ORGANIZATIONS.flatMap(({ users }) => users.map(({ id }) => id));

    expect(new Set(agreements).size).toBe(ORGANIZATIONS.length);
    expect(new Set(userIds).size).toBe(userIds.length);
  });

  it("leaves a deleted organization without users and gives every other one an admin", () => {
    const wrong = ORGANIZATIONS.filter(({ status, users }) =>
      status === "deleted" ? users.length > 0 : !users.some((user) => user.isAdmin),
    );

    expect(idsOf(wrong)).toEqual([]);
  });

  // The Maturity table shows the last activity: a later login would contradict it.
  it("adds no user before the organization exists and logs none in after its last activity", () => {
    const outOfOrder = ORGANIZATIONS.filter(({ createdAt, lastActivityAt, users }) =>
      users.some(
        (user) =>
          user.createdAt < createdAt ||
          (user.lastLoginAt !== null &&
            (user.lastLoginAt < user.createdAt || user.lastLoginAt > lastActivityAt)),
      ),
    );

    expect(idsOf(outOfOrder)).toEqual([]);
  });

  it("has organizations on every maturity level", () => {
    const levels = new Set(ORGANIZATIONS.map((organization) => maturityLevelAt(organization, NOW)));

    expect([...levels].sort()).toEqual([0, 1, 2, 3, 4]);
  });
});

describe("filtering the organizations by the sidebar's picks", () => {
  it("keeps every organization when nothing is picked", () => {
    expect(filterOrganizations(NOTHING)).toHaveLength(ORGANIZATIONS.length);
  });

  it("keeps only the picked statuses", () => {
    const kept = filterOrganizations({ ...NOTHING, statuses: ["terminated", "deleted"] });

    expect(new Set(kept.map(({ status }) => status))).toEqual(new Set(["terminated", "deleted"]));
  });

  it("keeps only the picked billing statuses", () => {
    const kept = filterOrganizations({ ...NOTHING, billingStatuses: ["trial"] });

    expect(new Set(kept.map(({ billingStatus }) => billingStatus))).toEqual(new Set(["trial"]));
  });

  it("skips the one filter it is told to ignore", () => {
    const filters: DashboardFilters = {
      ...NOTHING,
      statuses: ["deleted"],
      billingStatuses: ["paid"],
    };

    expect(filterOrganizations(filters, "statuses")).toEqual(
      filterOrganizations({ ...filters, statuses: [] }),
    );
    expect(filterOrganizations(filters, "billingStatuses")).toEqual(
      filterOrganizations({ ...filters, billingStatuses: [] }),
    );
  });

  it("keeps the organizations with a datasource on a picked provider", () => {
    const kept = filterOrganizations({ ...NOTHING, providers: ["gcp"] });

    expect(idsOf(kept)).toEqual(
      idsOf(
        ORGANIZATIONS.filter(({ datasources }) =>
          datasources.some((source) => source.provider === "gcp"),
        ),
      ),
    );
    expect(kept.length).toBeGreaterThan(0);
  });

  it("counts both end days of a created range", () => {
    const kept = filterOrganizations({ ...NOTHING, dates: { created: dayOf(OLDEST.createdAt) } });

    expect(idsOf(kept)).toEqual([OLDEST.id]);
  });

  it("leaves out an organization created the day after the range", () => {
    const dayBefore = addDays(new Date(OLDEST.createdAt), -1);

    expect(
      filterOrganizations({ ...NOTHING, dates: { created: { from: dayBefore, to: dayBefore } } }),
    ).toEqual([]);
  });

  it("keeps an organization that matches either of two date ranges", () => {
    const kept = filterOrganizations({
      ...NOTHING,
      dates: { created: dayOf(OLDEST.createdAt), updated: dayOf(LAST_UPDATED.updatedAt) },
    });

    expect(idsOf(kept)).toEqual(expect.arrayContaining([OLDEST.id, LAST_UPDATED.id]));
    expect(kept.length).toBeLessThan(ORGANIZATIONS.length);
  });

  it("filters nothing by a date field ticked without a range", () => {
    expect(filterOrganizations({ ...NOTHING, dates: { created: null } })).toHaveLength(
      ORGANIZATIONS.length,
    );
  });
});

import { Suspense } from "react";

import { Outlet, useMatch } from "react-router-dom";

import type { AccountType } from "~api/ffc-api-model";
import { FEATURE_FLAGS } from "~app/featureFlags";
import { PATHS } from "~app/paths";
import { ACCESS_TAB_ROLES } from "~features/dashboard/accessRoles";
import { EntitlementDetailsHeader } from "~features/entitlements/components/EntitlementDetailsHeader";
import { DataSourceDetailsHeader } from "~features/organizations/components/DataSourceDetailsHeader";
import { OrganizationDetailsHeader } from "~features/organizations/components/OrganizationDetailsHeader";
import { PageShell, PageShellNavItem } from "~shared/components/page-shell";
import { useFixedT } from "~shared/hooks/useFixedT";
import { useUserRole } from "~shared/hooks/useUserRole";

export function MainLayout() {
  const tNav = useFixedT("shared:nav");
  const { role } = useUserRole();

  const navItems: PageShellNavItem[] = [
    ...(FEATURE_FLAGS.dashboard
      ? [
          {
            path: PATHS.dashboard.adoption,
            label: tNav("adoption"),
            role: ["admin", "operations", "affiliate"] as AccountType[],
          },
        ]
      : []),
    {
      path: PATHS.organizations.root,
      label: tNav("organizations"),
      role: ["admin", "operations"] as AccountType[],
    },
    {
      path: PATHS.entitlements.root,
      label: tNav("entitlements"),
      role: ["admin", "operations", "affiliate"] as AccountType[],
    },
    ...(FEATURE_FLAGS.dashboard
      ? [{ path: PATHS.dashboard.access, label: tNav("users"), role: [...ACCESS_TAB_ROLES] }]
      : []),
  ].filter((item) => {
    return item.role?.includes(role || "affiliate");
  });

  const entitlementMatch = useMatch(PATHS.entitlements.detailMatch);
  const organizationMatch = useMatch(PATHS.organizations.detailMatch);
  const dataSourceMatch = useMatch(PATHS.organizations.dataSourceMatch);

  const header = renderHeader();

  function renderHeader() {
    if (entitlementMatch?.params.entitlementId) {
      return (
        <EntitlementDetailsHeader
          entitlementId={entitlementMatch.params.entitlementId}
          backUrl={PATHS.entitlements.root}
        />
      );
    }
    if (dataSourceMatch?.params.dataSourceId && organizationMatch?.params.organizationId) {
      return (
        <DataSourceDetailsHeader
          organizationId={organizationMatch.params.organizationId}
          dataSourceId={dataSourceMatch.params.dataSourceId}
          backUrl={PATHS.organizations.dataSources(organizationMatch.params.organizationId)}
        />
      );
    }
    if (organizationMatch?.params.organizationId) {
      return (
        <OrganizationDetailsHeader
          organizationId={organizationMatch.params.organizationId}
          backUrl={PATHS.organizations.root}
        />
      );
    }

    return <PageShell.Header items={navItems} />;
  }

  return (
    <PageShell>
      {header}
      <PageShell.Content>
        {/* Routes are lazy: without a boundary here, a page loading suspends the boundary
            above the layout and the header bar unmounts with it. */}
        <Suspense fallback={null}>
          <Outlet />
        </Suspense>
      </PageShell.Content>
    </PageShell>
  );
}

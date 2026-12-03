import { useNavigate } from "react-router-dom";

import { Button } from "@swo/design-system/button";

import { organizationsWithFilters } from "~organizations/list/filteredListLink";
import { useFixedT } from "~shared/hooks/useFixedT";

import { useDashboardFilters } from "./DashboardFiltersContext";

/** Opens the Organizations list on a temporary grid view carrying the sidebar's picks. */
export function OrganizationsLink() {
  const tLink = useFixedT("dashboard:filters:organizationsLink");
  const navigate = useNavigate();
  const { filters } = useDashboardFilters();

  return (
    <Button
      type={"primary"}
      className={"ffc-filter-bar__action"}
      onClick={() => navigate(organizationsWithFilters(filters, tLink("viewTitle")))}
    >
      {tLink("open")}
    </Button>
  );
}

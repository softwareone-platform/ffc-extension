import { useNavigate } from "react-router-dom";

import { Button } from "@swo/design-system/button";

import { ListFilters, organizationsWithFilters } from "~organizations/list/filteredListLink";

import { useDashboardFilters } from "./DashboardFiltersContext";

export type PanelOrganizationsLinkProps = {
  label: string;
  /** Names the temporary grid view the list opens on. */
  viewTitle: string;
  /** What the panel shows on top of the sidebar's picks; replaces a pick of the same filter. */
  narrowTo?: Partial<ListFilters>;
};

/** Opens the Organizations list on the sidebar's picks, narrowed to what the panel shows. */
export function PanelOrganizationsLink({
  label,
  viewTitle,
  narrowTo,
}: PanelOrganizationsLinkProps) {
  const navigate = useNavigate();
  const { filters } = useDashboardFilters();

  return (
    <Button
      type={"outline"}
      onClick={() => navigate(organizationsWithFilters({ ...filters, ...narrowTo }, viewTitle))}
    >
      {label}
    </Button>
  );
}

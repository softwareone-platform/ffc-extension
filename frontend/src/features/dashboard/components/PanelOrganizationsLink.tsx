import { useNavigate } from "react-router-dom";

import { Button } from "@swo/design-system/button";
import { Icon } from "@swo/design-system/icon";

import { organizationsWithFilters } from "~organizations/list/filteredListLink";

import { useDashboardFilters } from "./DashboardFiltersContext";
import { LinkedFilters, PickedFilters } from "./PickedFilters";

export type PanelOrganizationsLinkProps = {
  label: string;
  /** Names the temporary grid view the list opens on. */
  viewTitle: string;
  /** What the panel shows on top of the sidebar's picks; replaces a pick of the same filter. */
  narrowTo?: Partial<LinkedFilters>;
};

/**
 * Opens the Organizations list on the sidebar's picks, narrowed to what the panel shows. The
 * counter before the link lists what it carries.
 */
export function PanelOrganizationsLink({
  label,
  viewTitle,
  narrowTo,
}: PanelOrganizationsLinkProps) {
  const navigate = useNavigate();
  const { filters } = useDashboardFilters();
  const linked = { ...filters, ...narrowTo };

  return (
    <div className={"ffc-panel-link"}>
      <PickedFilters filters={linked} variant={"chip"} />
      <Button type={"text"} onClick={() => navigate(organizationsWithFilters(linked, viewTitle))}>
        <span className={"ffc-panel-link__label"}>
          {label}
          <Icon name={"arrow_forward"} size={16} />
        </span>
      </Button>
    </div>
  );
}

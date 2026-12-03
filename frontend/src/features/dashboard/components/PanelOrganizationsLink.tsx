import { useNavigate } from "react-router-dom";

import { Button } from "@swo/design-system/button";

import { ListFilters, organizationsWithFilters } from "~organizations/list/filteredListLink";
import { InlineTag } from "~shared/components/InlineTag";

import { useDashboardFilters } from "./DashboardFiltersContext";

export type PanelOrganizationsLinkProps = {
  label: string;
  /** A short note after the label, e.g. that the link relies on mock filters. */
  tag?: string;
  /** Names the temporary grid view the list opens on. */
  viewTitle: string;
  /** What the panel shows on top of the sidebar's picks; replaces a pick of the same filter. */
  narrowTo?: Partial<ListFilters>;
};

/** Opens the Organizations list on the sidebar's picks, narrowed to what the panel shows. */
export function PanelOrganizationsLink({
  label,
  tag,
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
      {/* One element: the DS button lays its children out as flex items, which drops the space. */}
      <span>
        {label}
        {tag ? <InlineTag>{tag}</InlineTag> : null}
      </span>
    </Button>
  );
}

import { useNavigate } from "react-router-dom";

import { Button } from "@swo/design-system/button";
import { Popover } from "@swo/design-system/popover";

import { organizationsWithFilters } from "~organizations/list/filteredListLink";
import { useFixedT } from "~shared/hooks/useFixedT";

import { useDashboardFilters } from "./DashboardFiltersContext";
import { formatRange } from "./dateRanges";

/**
 * Opens the Organizations list on a temporary grid view carrying the sidebar's picks. The
 * counter beside the button lists them on click, so the details work on touch too.
 */
export function OrganizationsLink() {
  const tLink = useFixedT("dashboard:filters:organizationsLink");
  const tFilters = useFixedT("dashboard:filters");
  const tDateField = useFixedT("dashboard:filters:dateField");
  const tStatus = useFixedT("dashboard:filters:status");
  const tBilling = useFixedT("dashboard:filters:billing");
  const tProvider = useFixedT("dashboard:filters:provider");
  const navigate = useNavigate();
  const { filters } = useDashboardFilters();

  const list = (labels: string[]) => labels.join(", ");
  const picks = [
    {
      label: tFilters("dateRange"),
      // The range goes to Organizations only for a ticked date field, and counts once.
      count: filters.dateFields.length > 0 ? 1 : 0,
      values: `${list(filters.dateFields.map((field) => tDateField(field)))}: ${formatRange(filters)}`,
    },
    {
      label: tFilters("organisationStatus"),
      count: filters.statuses.length,
      values: list(filters.statuses.map((status) => tStatus(status))),
    },
    {
      label: tFilters("billingStatus"),
      count: filters.billingStatuses.length,
      values: list(filters.billingStatuses.map((status) => tBilling(status))),
    },
    {
      label: tFilters("cloudProvider"),
      count: filters.providers.length,
      values: list(filters.providers.map((provider) => tProvider(provider))),
    },
  ].filter((pick) => pick.count > 0);
  const count = picks.reduce((sum, pick) => sum + pick.count, 0);

  return (
    <div className={"ffc-filter-bar__link"}>
      <Button
        type={"primary"}
        className={"ffc-filter-bar__action"}
        onClick={() => navigate(organizationsWithFilters(filters, tLink("viewTitle")))}
      >
        {tLink("open")}
      </Button>

      {count > 0 && (
        <Popover
          trigger={"click"}
          keepOpenOnOutsideClick={false}
          cssPosition={"fixed"}
          positions={[{ position: "top-start" }, { position: "bottom-start" }]}
          // The DS writes its own background inline, so the surface colour goes through the prop.
          color={"var(--brand-white)"}
          className={"ffc-filter-details"}
        >
          <Popover.Target>
            {/* DS `Button` takes no ARIA props, so the disclosure trigger is a native button. */}
            <button
              type={"button"}
              className={"ffc-filter-bar__badge ffc-filter-bar__badge--button"}
              aria-haspopup={"dialog"}
              aria-label={tLink("details", { count })}
            >
              {count}
            </button>
          </Popover.Target>
          <Popover.Content>
            <dl className={"ffc-filter-details__list"}>
              {picks.map((pick) => (
                <div key={pick.label} className={"ffc-filter-details__item"}>
                  <dt>{pick.label}</dt>
                  <dd>{pick.values}</dd>
                </div>
              ))}
            </dl>
          </Popover.Content>
        </Popover>
      )}
    </div>
  );
}

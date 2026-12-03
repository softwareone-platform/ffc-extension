import { useNavigate } from "react-router-dom";

import { Button } from "@swo/design-system/button";
import { Popover } from "@swo/design-system/popover";

import { organizationsWithFilters } from "~organizations/list/filteredListLink";
import { InlineTag } from "~shared/components/InlineTag";
import { useFixedT } from "~shared/hooks/useFixedT";
import { useFormatDate } from "~shared/hooks/useFormatDate";

import { useDashboardFilters } from "./DashboardFiltersContext";
import { DATE_FIELDS, formatRange } from "./dateRanges";

/**
 * Opens the Organizations list on a temporary grid view carrying the sidebar's picks. The
 * counter beside the button lists them on click, so the details work on touch too.
 */
export function OrganizationsLink() {
  const tDashboard = useFixedT("dashboard");
  const tLink = useFixedT("dashboard:filters:organizationsLink");
  const tFilters = useFixedT("dashboard:filters");
  const tDateField = useFixedT("dashboard:filters:dateField");
  const tStatus = useFixedT("dashboard:filters:status");
  const tBilling = useFixedT("dashboard:filters:billing");
  const tProvider = useFixedT("dashboard:filters:provider");
  const formatDate = useFormatDate();
  const navigate = useNavigate();
  const { filters } = useDashboardFilters();

  const list = (labels: string[]) => labels.join(", ");
  const picks = [
    // A ticked date field counts once, whatever its range.
    ...DATE_FIELDS.flatMap((field) => {
      const range = filters.dates[field];
      return range
        ? [{ label: tDateField(field), count: 1, values: formatRange(range, formatDate) }]
        : [];
    }),
    {
      label: tFilters("organisationStatus"),
      count: filters.statuses.length,
      values: list(filters.statuses.map((status) => tStatus(status))),
    },
    {
      label: tFilters("billingStatus"),
      tag: tDashboard("mockTag"),
      count: filters.billingStatuses.length,
      values: list(filters.billingStatuses.map((status) => tBilling(status))),
    },
    {
      label: tFilters("cloudProvider"),
      tag: tDashboard("mockTag"),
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
                  <dt>
                    {pick.label}
                    {"tag" in pick && <InlineTag>{pick.tag}</InlineTag>}
                  </dt>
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

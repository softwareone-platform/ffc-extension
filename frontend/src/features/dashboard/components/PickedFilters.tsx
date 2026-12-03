import type { ComponentProps } from "react";

import { Chip } from "@swo/design-system/chip";
import { Icon } from "@swo/design-system/icon";
import { Popover } from "@swo/design-system/popover";

import type { ListFilters } from "~organizations/list/filteredListLink";
import { InlineTag } from "~shared/components/InlineTag";
import { useFixedT } from "~shared/hooks/useFixedT";
import { useFormatDate } from "~shared/hooks/useFormatDate";

import type { DashboardFilters } from "./DashboardFiltersContext";
import { DATE_FIELDS, formatRange } from "./dateRanges";

/** The sidebar's picks, plus the datasource state only a panel narrows by. */
export type LinkedFilters = DashboardFilters & Pick<ListFilters, "datasources">;

type Variant = "badge" | "chip";

export type PickedFiltersProps = {
  /** What the link beside the counter carries to the Organizations list. */
  filters: LinkedFilters;
  /** `badge` is pinned to the corner of the sidebar's button; `chip` sits before a panel's link. */
  variant: Variant;
};

// Module scope: the DS Popover repositions whenever this array changes identity.
const POSITIONS: Record<Variant, ComponentProps<typeof Popover>["positions"]> = {
  badge: [{ position: "top-start" }, { position: "bottom-start" }],
  chip: [{ position: "bottom-end" }, { position: "top-end" }],
};

const LABEL_KEY = { badge: "details", chip: "carried" } as const;

// A row per filter with a pick, in the sidebar's order.
function usePicks(filters: LinkedFilters) {
  const tDashboard = useFixedT("dashboard");
  const tFilters = useFixedT("dashboard:filters");
  const tDateField = useFixedT("dashboard:filters:dateField");
  const tStatus = useFixedT("dashboard:filters:status");
  const tBilling = useFixedT("dashboard:filters:billing");
  const tProvider = useFixedT("dashboard:filters:provider");
  const tDatasources = useFixedT("dashboard:filters:datasourceState");
  const formatDate = useFormatDate();

  const list = (labels: string[]) => labels.join(", ");
  const mockTag = tDashboard("mockTag");

  return [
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
      tag: mockTag,
      count: filters.billingStatuses.length,
      values: list(filters.billingStatuses.map((status) => tBilling(status))),
    },
    {
      label: tFilters("cloudProvider"),
      tag: mockTag,
      count: filters.providers.length,
      values: list(filters.providers.map((provider) => tProvider(provider))),
    },
    {
      label: tFilters("datasources"),
      tag: mockTag,
      count: filters.datasources ? 1 : 0,
      values: filters.datasources ? tDatasources(filters.datasources) : "",
    },
  ].filter((pick) => pick.count > 0);
}

/**
 * Counts the options a link to the Organizations list carries and lists them on click, so the
 * details work on touch too. Shows nothing when the link carries no filter.
 */
export function PickedFilters({ filters, variant }: PickedFiltersProps) {
  const tLink = useFixedT("dashboard:filters:organizationsLink");
  const picks = usePicks(filters);
  const count = picks.reduce((sum, pick) => sum + pick.count, 0);

  if (count === 0) {
    return null;
  }

  return (
    <Popover
      trigger={"click"}
      keepOpenOnOutsideClick={false}
      cssPosition={"fixed"}
      positions={POSITIONS[variant]}
      // The DS writes its own background inline, so the surface colour goes through the prop.
      color={"var(--brand-white)"}
      className={"ffc-filter-details"}
    >
      <Popover.Target>
        {/* DS `Button` takes no ARIA props, so the disclosure trigger is a native button. */}
        <button
          type={"button"}
          className={
            variant === "badge"
              ? "ffc-filter-bar__badge ffc-filter-bar__badge--button"
              : "ffc-picked-filters"
          }
          aria-haspopup={"dialog"}
          aria-label={tLink(LABEL_KEY[variant], { count })}
        >
          {variant === "badge" ? (
            count
          ) : (
            <Chip className={"ffc-picked-filters__chip"}>
              <Icon name={"filter_alt"} size={14} />
              {count}
            </Chip>
          )}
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
  );
}

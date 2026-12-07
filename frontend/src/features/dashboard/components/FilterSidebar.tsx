import { useState } from "react";

import { useMatch } from "react-router-dom";

import { Button } from "@swo/design-system/button";
import { Checkbox } from "@swo/design-system/checkbox";
import { Icon } from "@swo/design-system/icon";

import { InlineTag } from "~shared/components/InlineTag";
import { useFixedT } from "~shared/hooks/useFixedT";
import { useFormatDate } from "~shared/hooks/useFormatDate";

import {
  BILLING_STATUSES,
  BillingStatus,
  CLOUD_PROVIDERS,
  CloudProvider,
  ENGAGEMENT_LEVELS,
  EngagementLevel,
  ORGANISATION_STATUSES,
  OrganisationStatus,
  USER_TYPES,
  UserType,
} from "../api/model";
import { toCssColor } from "../chartColors";
import { BILLING_COLOR, PROVIDER_COLOR, STATUS_COLOR } from "../chartConfig";
import { PATHS } from "../paths";
import { toDashboardSearchParams, useDashboardFilters } from "./DashboardFiltersContext";
import { DateRangePicker } from "./DateRangePicker";
import { DATE_FIELDS, DateField, DateRange, formatRange } from "./dateRanges";
import { OrganizationsLink } from "./OrganizationsLink";

type FilterOption<T extends string> = { value: T; label: string; color?: number };

type CheckboxGroupProps<T extends string> = {
  label: string;
  /** A short note after the label, e.g. that the filter is mock data. */
  tag?: string;
  options: FilterOption<T>[];
  value: T[];
  onChange: (value: T[]) => void;
};

// An option with a colour shows the swatch the charts use, so the filter doubles as a legend.
function CheckboxGroup<T extends string>({
  label,
  tag,
  options,
  value,
  onChange,
}: CheckboxGroupProps<T>) {
  function toggle(option: T, isChecked: boolean) {
    // Rebuild from `options` so the picked values keep the canonical order whatever the click order.
    onChange(
      options
        .map((item) => item.value)
        .filter((item) => (item === option ? isChecked : value.includes(item))),
    );
  }

  return (
    <fieldset className={"ffc-checkbox-group"}>
      <legend className={"ffc-multiselect__label"}>
        {label}
        {tag ? <InlineTag>{tag}</InlineTag> : null}
      </legend>
      {options.map((option) => (
        <Checkbox
          key={option.value}
          value={option.value}
          isChecked={value.includes(option.value)}
          onChange={(event) => toggle(option.value, event.target.checked)}
          label={
            <span className={"ffc-select-option"}>
              {option.color !== undefined && (
                <span
                  className={"ffc-select-option__swatch"}
                  style={{ background: toCssColor(option.color) }}
                />
              )}
              {option.label}
            </span>
          }
        />
      ))}
    </fieldset>
  );
}

type DateFieldFilterProps = {
  label: string;
  isTicked: boolean;
  /** `null` while the ticked field has no range yet. */
  range: DateRange | null;
  onToggle: (isChecked: boolean) => void;
  onChange: (range: DateRange | null) => void;
};

// A checkbox that takes its own date range from the dropdown beside it once ticked.
function DateFieldFilter({ label, isTicked, range, onToggle, onChange }: DateFieldFilterProps) {
  const tFilters = useFixedT("dashboard:filters");
  const formatDate = useFormatDate();

  return (
    <div>
      <div className={"ffc-checkbox-group__row"}>
        <Checkbox
          value={label}
          isChecked={isTicked}
          onChange={(event) => onToggle(event.target.checked)}
          label={label}
        />
        {isTicked && (
          <DateRangePicker
            title={tFilters("rangeOf", { field: label })}
            value={range}
            onChange={onChange}
          />
        )}
      </div>
      {isTicked && (
        <span className={"ffc-checkbox-group__value"}>
          {range ? formatRange(range, formatDate) : tFilters("noRange")}
        </span>
      )}
    </div>
  );
}

/**
 * Persistent left-column filter panel for the dashboard, modelled on the SWO `Navigation.SideNav`
 * (250px expanded / 72px collapsed with a floating circular collapse button on the right edge).
 * Created and Updated are checkboxes that each take their own date range from the dropdown
 * beside them, and filter nothing until they have one; the multi-value filters are DS `Checkbox` groups. "Show in
 * Organizations" carries every filter to that list. The Users & Access tab gets its own items
 * in their place: a Last login range, Engagement and User type, and no link to Organizations.
 * Every change commits directly to `DashboardFiltersContext` so the dashboard updates live; the previous
 * payload stays visible via react-query's `keepPreviousData` so there's no flash while the next
 * fetch is in flight.
 */
export function FilterSidebar() {
  const tDashboard = useFixedT("dashboard");
  const tFilters = useFixedT("dashboard:filters");
  const tDateField = useFixedT("dashboard:filters:dateField");
  const tStatus = useFixedT("dashboard:filters:status");
  const tBilling = useFixedT("dashboard:filters:billing");
  const tProvider = useFixedT("dashboard:filters:provider");
  const tLevels = useFixedT("dashboard:access:engagement:levels");
  const tUserTypes = useFixedT("shared:grid:userTypes");

  const { filters, setFilters, resetFilters } = useDashboardFilters();
  // Opens collapsed: the view gets the full width until the user asks for the filters.
  const [isCollapsed, setIsCollapsed] = useState(true);
  const isAccessTab = useMatch(PATHS.users) !== null;

  // A ticked field waits for its range; unticking drops the field with its range.
  function toggleDateField(field: DateField, isChecked: boolean) {
    const { [field]: _dropped, ...rest } = filters.dates;
    setFilters({ ...filters, dates: isChecked ? { ...filters.dates, [field]: null } : rest });
  }

  function toggleLastLogin(isChecked: boolean) {
    const { lastLogin: _dropped, ...rest } = filters;
    setFilters(isChecked ? { ...filters, lastLogin: null } : rest);
  }

  const statusOptions: FilterOption<OrganisationStatus>[] = ORGANISATION_STATUSES.map((status) => ({
    value: status,
    label: tStatus(status),
    color: STATUS_COLOR[status],
  }));
  const billingOptions: FilterOption<BillingStatus>[] = BILLING_STATUSES.map((status) => ({
    value: status,
    label: tBilling(status),
    color: BILLING_COLOR[status],
  }));
  const providerOptions: FilterOption<CloudProvider>[] = CLOUD_PROVIDERS.map((provider) => ({
    value: provider,
    label: tProvider(provider),
    color: PROVIDER_COLOR[provider],
  }));

  const engagementOptions: FilterOption<EngagementLevel>[] = ENGAGEMENT_LEVELS.map((level) => ({
    value: level,
    label: tLevels(level),
  }));
  const userTypeOptions: FilterOption<UserType>[] = USER_TYPES.map((type) => ({
    value: type,
    label: tUserTypes(type),
  }));

  const statusGroup = (
    <div className={"ffc-filter-bar__group"}>
      <CheckboxGroup
        label={tFilters("organisationStatus")}
        options={statusOptions}
        value={filters.statuses}
        onChange={(statuses) => setFilters({ ...filters, statuses })}
      />
    </div>
  );
  const billingGroup = (
    <div className={"ffc-filter-bar__group"}>
      <CheckboxGroup
        label={tFilters("billingStatus")}
        tag={tDashboard("mockTag")}
        options={billingOptions}
        value={filters.billingStatuses}
        onChange={(billingStatuses) => setFilters({ ...filters, billingStatuses })}
      />
    </div>
  );
  // The same pick under the name each tab gives it.
  const providerGroup = (
    <div className={"ffc-filter-bar__group"}>
      <CheckboxGroup
        label={tFilters(isAccessTab ? "hyperscaler" : "cloudProvider")}
        tag={tDashboard("mockTag")}
        options={providerOptions}
        value={filters.providers}
        onChange={(providers) => setFilters({ ...filters, providers })}
      />
    </div>
  );

  // Only picks are written to the URL, so an empty query is an untouched sidebar.
  const isDefault = toDashboardSearchParams(filters).toString() === "";

  return (
    <aside
      className={`ffc-filter-bar${isCollapsed ? " ffc-filter-bar--collapsed" : ""}`}
      data-testid={"ffc-filter-bar"}
    >
      <div className={"ffc-filter-bar__sticky"}>
        <button
          type={"button"}
          className={"ffc-filter-bar__collapse-button"}
          aria-expanded={!isCollapsed}
          aria-controls={"ffc-filter-bar-body"}
          aria-label={tFilters(isCollapsed ? "expand" : "collapse")}
          onClick={() => setIsCollapsed((current) => !current)}
        >
          <Icon name={isCollapsed ? "arrow_forward_ios" : "arrow_back_ios"} size={12} />
        </button>

        <div className={"ffc-filter-bar__header"}>
          <Icon name={"settings"} size={20} className={"ffc-filter-bar__icon"} />
          {!isCollapsed && <span className={"ffc-filter-bar__title"}>{tFilters("title")}</span>}
        </div>

        {!isCollapsed && (
          <div id={"ffc-filter-bar-body"} className={"ffc-filter-bar__body-inner"}>
            <div className={"ffc-filter-bar__group"}>
              <fieldset className={"ffc-checkbox-group"}>
                <legend className={"ffc-multiselect__label"}>{tFilters("dateRange")}</legend>
                {isAccessTab ? (
                  <DateFieldFilter
                    label={tDateField("lastLogin")}
                    isTicked={filters.lastLogin !== undefined}
                    range={filters.lastLogin ?? null}
                    onToggle={toggleLastLogin}
                    onChange={(lastLogin) => setFilters({ ...filters, lastLogin })}
                  />
                ) : (
                  DATE_FIELDS.map((field) => (
                    <DateFieldFilter
                      key={field}
                      label={tDateField(field)}
                      isTicked={field in filters.dates}
                      range={filters.dates[field] ?? null}
                      onToggle={(isChecked) => toggleDateField(field, isChecked)}
                      onChange={(next) =>
                        setFilters({ ...filters, dates: { ...filters.dates, [field]: next } })
                      }
                    />
                  ))
                )}
              </fieldset>
            </div>

            {isAccessTab ? (
              <>
                <div className={"ffc-filter-bar__group"}>
                  <CheckboxGroup
                    label={tFilters("engagement")}
                    options={engagementOptions}
                    value={filters.engagements}
                    onChange={(engagements) => setFilters({ ...filters, engagements })}
                  />
                </div>
                <div className={"ffc-filter-bar__group"}>
                  <CheckboxGroup
                    label={tFilters("userType")}
                    options={userTypeOptions}
                    value={filters.userTypes}
                    onChange={(userTypes) => setFilters({ ...filters, userTypes })}
                  />
                </div>
                {providerGroup}
                {statusGroup}
                {billingGroup}
              </>
            ) : (
              <>
                {statusGroup}
                {billingGroup}
                {providerGroup}
                <OrganizationsLink />
              </>
            )}

            <Button
              type={"outline"}
              className={"ffc-filter-bar__action"}
              onClick={resetFilters}
              isDisabled={isDefault}
            >
              {tFilters("reset")}
            </Button>
          </div>
        )}
      </div>
    </aside>
  );
}

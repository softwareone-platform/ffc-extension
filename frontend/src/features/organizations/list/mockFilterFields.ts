import type { Expression } from "@swo/design-system/grid";

// Dashboard filters the organizations API has no field for yet. The grid offers them as filter
// conditions so a link from the dashboard shows every pick; remove with the real API fields.
export const MOCK_FILTER_FIELDS = {
  billingStatus: "billing_status",
  cloudProvider: "cloud_provider",
  datasources: "datasources",
} as const;

export const MOCK_BILLING_STATUSES = ["paid", "trial"] as const;
export const MOCK_CLOUD_PROVIDERS = ["azure", "aws", "gcp"] as const;
export const MOCK_DATASOURCE_STATES = ["none", "connected"] as const;

// The grid leaves a condition out of the request when its transform returns nothing, while the
// filter editor keeps showing it. The DS types the result as `Expression`, hence the cast.
export const dropFromRequest = () => null as unknown as Expression;

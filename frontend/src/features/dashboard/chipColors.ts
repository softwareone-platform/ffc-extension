// Chip colours for the values the dashboard's tables show, one reading per value on every tab.

// Same green / gray / red reading as the status charts and the sidebar swatches.
export const STATUS_CHIP_COLORS = {
  active: "success",
  terminated: "gray",
  deleted: "danger",
} as const;

export const BILLING_CHIP_COLORS = { paid: "success", trial: "warning" } as const;

export const ENGAGEMENT_CHIP_COLORS = {
  engaged: "success",
  idle: "warning",
  dormant: "gray",
} as const;

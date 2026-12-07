export const SEGMENTS = {
  root: "dashboard",
  adoption: "adoption",
  users: "users",
  consumption: "consumption",
  health: "health",
  maturity: "maturity",
} as const;

// The two views in the main menu sit at the top level; the ones without a menu item stay
// under `/dashboard`.
export const PATHS = {
  root: `/${SEGMENTS.root}`,
  adoption: `/${SEGMENTS.adoption}`,
  users: `/${SEGMENTS.users}`,
  consumption: `/${SEGMENTS.root}/${SEGMENTS.consumption}`,
  health: `/${SEGMENTS.root}/${SEGMENTS.health}`,
  maturity: `/${SEGMENTS.root}/${SEGMENTS.maturity}`,
} as const;

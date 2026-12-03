export type DateRange = { from: Date; to: Date };

// The organization dates the sidebar filters by, each with its own range.
export const DATE_FIELDS = ["created", "updated"] as const;
export type DateField = (typeof DATE_FIELDS)[number];

/** Both ends through the caller's formatter, so a range reads as the dates in the grids do. */
export function formatRange({ from, to }: DateRange, formatDate: (date: Date) => string): string {
  return `${formatDate(from)} - ${formatDate(to)}`;
}

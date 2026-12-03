import { format } from "date-fns";

export type DateRange = { from: Date; to: Date };

// The organization dates the sidebar filters by, each with its own range.
export const DATE_FIELDS = ["created", "updated"] as const;
export type DateField = (typeof DATE_FIELDS)[number];

/** `dd.MM.yyyy` → "28.11.2026", short enough for both ends to fit one sidebar line. */
const DAY_FORMAT = "dd.MM.yyyy";

export function formatRange({ from, to }: DateRange): string {
  return `${format(from, DAY_FORMAT)} - ${format(to, DAY_FORMAT)}`;
}

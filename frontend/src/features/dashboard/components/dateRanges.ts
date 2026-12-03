import { addDays, differenceInMonths, format } from "date-fns";

export type DateRange = { from: Date; to: Date };

// The organization dates the sidebar filters by, each with its own range.
export const DATE_FIELDS = ["created", "updated"] as const;
export type DateField = (typeof DATE_FIELDS)[number];

/** `dd.MM.yyyy` → "28.11.2026", short enough for both ends to fit one sidebar line. */
const DAY_FORMAT = "dd.MM.yyyy";

// Whole months a range covers, both end days included: 1 Jul - 30 Sep is 3, and so is
// 3 Jul - 3 Oct. Anything shorter than a month counts as 1.
export function rangeMonths({ from, to }: DateRange): number {
  return Math.max(1, differenceInMonths(addDays(to, 1), from));
}

export function formatRange({ from, to }: DateRange): string {
  return `${format(from, DAY_FORMAT)} - ${format(to, DAY_FORMAT)}`;
}

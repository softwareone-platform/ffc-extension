import {
  endOfMonth,
  endOfYear,
  format,
  isSameDay,
  startOfDay,
  startOfMonth,
  startOfYear,
  subMonths,
  subYears,
} from "date-fns";

export type DateRangeValue = { from?: Date; to?: Date };

export const PRESET_KEYS = ["thisMonth", "lastMonth", "thisYear", "lastYear"] as const;
export type PresetKey = (typeof PRESET_KEYS)[number];

// The organization dates "Show in Organizations" can match the range against.
export const DATE_FIELDS = ["created", "updated"] as const;
export type DateField = (typeof DATE_FIELDS)[number];

/** The preset a dashboard opens on, and the one Reset returns to. */
export const DEFAULT_PRESET = "thisYear" satisfies PresetKey;

/** `dd.MM.yy` → "28.11.26", short enough to fit the sidebar. */
export const DISPLAY_DATE_FORMAT = "dd.MM.yy";

// The current calendar year. Day precision, so the range reads the same before and after a
// round trip through the URL and the query key doesn't change.
export function defaultDateRange() {
  const now = new Date();
  return { from: startOfYear(now), to: startOfDay(endOfYear(now)) };
}

// Names a range the way the user picked it. Compared by calendar day because the URL keeps
// dates only, so a preset's `endOfMonth` comes back as that day's midnight.
export function describeRange(range: { from: Date; to: Date }): PresetKey | undefined {
  return PRESET_KEYS.find((key) => {
    const candidate = presetRange(key);
    return (
      !!candidate.from &&
      !!candidate.to &&
      isSameDay(candidate.from, range.from) &&
      isSameDay(candidate.to, range.to)
    );
  });
}

export function presetRange(key: PresetKey): DateRangeValue {
  const now = new Date();
  switch (key) {
    case "thisMonth":
      return { from: startOfMonth(now), to: endOfMonth(now) };
    case "lastMonth": {
      const prev = subMonths(now, 1);
      return { from: startOfMonth(prev), to: endOfMonth(prev) };
    }
    case "thisYear":
      return { from: startOfYear(now), to: endOfYear(now) };
    case "lastYear": {
      const prev = subYears(now, 1);
      return { from: startOfYear(prev), to: endOfYear(prev) };
    }
  }
}

export function formatRange(
  value: DateRangeValue,
  dateFormat = DISPLAY_DATE_FORMAT,
): string | undefined {
  if (!value.from && !value.to) {
    return undefined;
  }
  if (value.from && !value.to) {
    return `${format(value.from, dateFormat)} - …`;
  }
  if (!value.from && value.to) {
    return `… - ${format(value.to, dateFormat)}`;
  }
  return `${format(value.from as Date, dateFormat)} - ${format(value.to as Date, dateFormat)}`;
}

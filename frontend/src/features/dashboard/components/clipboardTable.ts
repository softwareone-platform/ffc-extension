import type { GridExportColumnDescriptor } from "@swo/design-system/grid";

/** The text of a field's cell, for the fields a grid shows as something other than their value. */
export type CellTexts<T> = Partial<Record<string, (row: T) => string>>;

// A spreadsheet runs a pasted cell that starts with one of these as a formula.
const FORMULA_START = /^[=+\-@]/;

// A tab or a line break inside a cell would start the next cell or row.
const CELL_BREAKS = /[\t\r\n]+/g;

function clean(text: string): string {
  const cell = text.replace(CELL_BREAKS, " ");
  return FORMULA_START.test(cell) ? `'${cell}` : cell;
}

// `2026-11-03 10:22:11` is a date to a spreadsheet; the ISO form with `T` and `Z` stays text.
function dateText(value: string): string {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? value : date.toISOString().slice(0, 19).replace("T", " ");
}

const isDate = (type: GridExportColumnDescriptor["type"]) => type === "date" || type === "datetime";

function valueText(value: unknown, type: GridExportColumnDescriptor["type"]): string {
  if (value === null || value === undefined) return "";
  if (Array.isArray(value)) return value.join(", ");
  if (isDate(type) && typeof value === "string") return dateText(value);
  return String(value);
}

/**
 * The rows as tab-separated text with a header line, the form a spreadsheet pastes into cells.
 * Dates are written in UTC and say so in their header.
 */
export function toClipboardTable<T extends Record<string, unknown>>(
  columns: GridExportColumnDescriptor[],
  rows: T[],
  texts: CellTexts<T> = {},
): string {
  const header = columns.map(({ title, type }) => (isDate(type) ? `${title} (UTC)` : title));
  const lines = rows.map((row) =>
    columns.map(({ name, type }) => {
      const text = texts[name];
      if (text) return clean(text(row));
      const value = row[name];
      // A number is written as it is: `-5` is a value, not a formula.
      return typeof value === "number" ? String(value) : clean(valueText(value, type));
    }),
  );
  return [header.map(clean), ...lines].map((cells) => cells.join("\t")).join("\n");
}

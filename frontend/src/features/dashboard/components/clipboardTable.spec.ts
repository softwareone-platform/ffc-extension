import type { GridExportColumnDescriptor } from "@swo/design-system/grid";

import { toClipboardTable } from "./clipboardTable";

type Row = {
  name: string;
  users: number;
  lastLogin: string | null;
  providers: string[];
};

const COLUMNS: GridExportColumnDescriptor[] = [
  { name: "name", title: "Name", type: "text" },
  { name: "users", title: "Users", type: "number" },
  { name: "lastLogin", title: "Last login", type: "date" },
  { name: "providers", title: "Hyperscalers" },
];

const ROW: Row = {
  name: "Aurora Energy",
  users: 3,
  lastLogin: "2026-11-03T10:22:11Z",
  providers: ["aws", "gcp"],
};

const cellsOf = (table: string) => table.split("\n").map((line) => line.split("\t"));

describe("toClipboardTable", () => {
  it("writes a header line and a line per row, cells separated by tabs", () => {
    const table = toClipboardTable(COLUMNS, [ROW, { ...ROW, name: "Halcyon Labs" }]);

    expect(cellsOf(table)).toEqual([
      ["Name", "Users", "Last login (UTC)", "Hyperscalers"],
      ["Aurora Energy", "3", "2026-11-03 10:22:11", "aws, gcp"],
      ["Halcyon Labs", "3", "2026-11-03 10:22:11", "aws, gcp"],
    ]);
  });

  it("writes the header alone when there are no rows", () => {
    expect(toClipboardTable(COLUMNS, [])).toBe("Name\tUsers\tLast login (UTC)\tHyperscalers");
  });

  it("leaves the cell of a missing value empty", () => {
    const [, cells] = cellsOf(toClipboardTable(COLUMNS, [{ ...ROW, lastLogin: null }]));

    expect(cells[2]).toBe("");
  });

  it("writes a date with an offset in UTC", () => {
    const [, cells] = cellsOf(
      toClipboardTable(COLUMNS, [{ ...ROW, lastLogin: "2026-11-03T10:22:11+02:00" }]),
    );

    expect(cells[2]).toBe("2026-11-03 08:22:11");
  });

  it("keeps a date it cannot read as it is", () => {
    const [, cells] = cellsOf(toClipboardTable(COLUMNS, [{ ...ROW, lastLogin: "yesterday" }]));

    expect(cells[2]).toBe("yesterday");
  });

  it("writes a field's own text in place of its value", () => {
    const [, cells] = cellsOf(
      toClipboardTable(COLUMNS, [ROW], {
        providers: (row) => row.providers.map((provider) => provider.toUpperCase()).join(" + "),
      }),
    );

    expect(cells[3]).toBe("AWS + GCP");
  });

  it.each(["=1+1", "+1", "-1", "@SUM(A1)"])(
    "marks %s as text, so a spreadsheet does not run it as a formula",
    (name) => {
      const [, cells] = cellsOf(toClipboardTable(COLUMNS, [{ ...ROW, name }]));

      expect(cells[0]).toBe(`'${name}`);
    },
  );

  it("marks a formula a field's own text returns", () => {
    const [, cells] = cellsOf(toClipboardTable(COLUMNS, [ROW], { name: () => "=cmd" }));

    expect(cells[0]).toBe("'=cmd");
  });

  it("writes a negative number as the number", () => {
    const [, cells] = cellsOf(toClipboardTable(COLUMNS, [{ ...ROW, users: -5 }]));

    expect(cells[1]).toBe("-5");
  });

  it("keeps a tab or a line break in a value inside its cell", () => {
    const table = toClipboardTable(COLUMNS, [{ ...ROW, name: "Aurora\tEnergy\r\nLtd" }]);

    expect(cellsOf(table)[1]).toEqual([
      "Aurora Energy Ltd",
      "3",
      "2026-11-03 10:22:11",
      "aws, gcp",
    ]);
    expect(cellsOf(table)).toHaveLength(2);
  });
});
